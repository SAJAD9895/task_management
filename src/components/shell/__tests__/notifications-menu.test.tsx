import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { NotificationsMenu } from "../notifications-menu"

describe("NotificationsMenu", () => {
  it("announces the unread count on the trigger", () => {
    render(<NotificationsMenu notifications={[]} unreadCount={3} />)
    expect(screen.getByRole("button", { name: "Notifications, 3 unread" })).toBeInTheDocument()
  })

  it("shows an empty state when there is nothing to read", async () => {
    const user = userEvent.setup()
    render(<NotificationsMenu notifications={[]} unreadCount={0} />)
    await user.click(screen.getByRole("button", { name: "Notifications" }))
    expect(await screen.findByText(/all caught up/i)).toBeInTheDocument()
  })

  it("lists notifications", async () => {
    const user = userEvent.setup()
    render(
      <NotificationsMenu
        unreadCount={1}
        notifications={[
          {
            id: "n1",
            title: "Expense awaiting approval",
            message: "Office supplies, submitted by a team member",
            createdAt: new Date().toISOString(),
            readAt: null,
          },
        ]}
      />,
    )
    await user.click(screen.getByRole("button", { name: /notifications/i }))
    expect(await screen.findByText("Expense awaiting approval")).toBeInTheDocument()
  })
})
