import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { DataTable, dataTableColumnHelper } from "../data-table"

type Row = { id: string; name: string; qty: number }
const col = dataTableColumnHelper<Row>()
const columns = col.columns([col.accessor("name", { header: "Name" }), col.accessor("qty", { header: "Quantity" })])

const rows: Row[] = [
  { id: "1", name: "Bolts", qty: 40 },
  { id: "2", name: "Anchors", qty: 5 },
  { id: "3", name: "Clamps", qty: 12 },
]

const bodyNames = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((r) => within(r).getAllByRole("cell")[0]?.textContent)

describe("DataTable", () => {
  it("renders rows with an accessible caption", () => {
    render(<DataTable caption="Products" columns={columns} data={rows} getRowId={(r) => r.id} />)
    expect(screen.getByRole("table", { name: "Products" })).toBeInTheDocument()
    expect(bodyNames()).toEqual(["Bolts", "Anchors", "Clamps"])
  })

  it("sorts when a header is clicked and exposes aria-sort", async () => {
    const user = userEvent.setup()
    render(<DataTable caption="Products" columns={columns} data={rows} />)
    await user.click(screen.getByRole("button", { name: /name/i }))
    expect(bodyNames()).toEqual(["Anchors", "Bolts", "Clamps"])
    expect(screen.getByRole("columnheader", { name: /name/i })).toHaveAttribute("aria-sort", "ascending")
  })

  it("shows the empty message when there is no data", () => {
    render(<DataTable caption="Products" columns={columns} data={[]} empty="No products yet." />)
    expect(screen.getByText("No products yet.")).toBeInTheDocument()
  })
})
