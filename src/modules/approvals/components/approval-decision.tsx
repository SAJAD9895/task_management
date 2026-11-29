"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { actOnApproval, withdrawApproval } from "../server/actions"

export function ApprovalDecision({ requestId, canAct, canWithdraw }: { requestId: string; canAct: boolean; canWithdraw: boolean }) {
  const router = useRouter()
  const [comment, setComment] = useState("")
  const [pending, start] = useTransition()

  const run = (action: "approve" | "reject" | "request_changes") =>
    start(async () => {
      if (action !== "approve" && !comment.trim()) {
        toast.error("Add a comment explaining your decision.")
        return
      }
      const r = await actOnApproval({ requestId, action, comment })
      if (r.ok) {
        toast.success(r.message ?? "Done.")
        setComment("")
        router.refresh()
      } else toast.error(r.error)
    })

  return (
    <div className="grid gap-3">
      {canAct ? (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="decision-comment">Comment</Label>
            <Textarea
              id="decision-comment"
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Required when rejecting or requesting changes"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => run("approve")}>Approve</Button>
            <Button disabled={pending} variant="outline" onClick={() => run("request_changes")}>Request changes</Button>
            <Button disabled={pending} variant="destructive" onClick={() => run("reject")}>Reject</Button>
          </div>
        </>
      ) : null}
      {canWithdraw ? (
        <Button
          variant="ghost"
          className="justify-self-start"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await withdrawApproval(requestId)
              if (r.ok) {
                toast.success(r.message ?? "Withdrawn.")
                router.refresh()
              } else toast.error(r.error)
            })
          }
        >
          Withdraw request
        </Button>
      ) : null}
    </div>
  )
}
