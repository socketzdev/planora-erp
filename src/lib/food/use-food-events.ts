// Live Food updates over SSE (GET /food/events). The browser EventSource is
// recreated manually so reconnects resume from the last received id and use
// a capped backoff (1s → 2s → 4s → 8s → 15s → 30s). A replayTruncated frame
// means more than 100 events were missed: the caller refetches the snapshot
// and the stream resumes from the new cursor. Disabled while the waiter is
// offline: queued offline work must not be overwritten by live refreshes.
import { useEffect, useRef, useState } from "react"

export type FoodLiveStatus = "live" | "reconnecting" | "offline"
export type FoodLiveEvent = {
  event: string; entityId: string; details: Record<string, unknown>
  createdAt: number; cursor: number
}

const BACKOFFS = [1000, 2000, 4000, 8000, 15000, 30000]

export function useFoodEvents(companyId: string, options: {
  enabled?: boolean
  onEvent?: (event: FoodLiveEvent) => void
  onResync?: () => void
} = {}) {
  const { enabled = true, onEvent, onResync } = options
  const [status, setStatus] = useState<FoodLiveStatus>(enabled ? "reconnecting" : "offline")
  const [cursor, setCursor] = useState(0)
  const lastIdRef = useRef(0)
  const attemptRef = useRef(0)
  const onEventRef = useRef(onEvent)
  onEventRef.current = onEvent
  const onResyncRef = useRef(onResync)
  onResyncRef.current = onResync

  useEffect(() => {
    if (!enabled) { setStatus("offline"); return }
    let stopped = false
    let source: EventSource | null = null
    let timer: number | undefined
    function connect() {
      if (stopped) return
      const query = lastIdRef.current > 0 ? "?lastEventId=" + lastIdRef.current : ""
      source = new EventSource("/api/tenants/" + encodeURIComponent(companyId) + "/food/events" + query)
      setStatus("reconnecting")
      source.addEventListener("food.sync", (event) => {
        const data = JSON.parse((event as MessageEvent).data) as { cursor: number }
        lastIdRef.current = data.cursor ?? lastIdRef.current
        setCursor(lastIdRef.current)
        attemptRef.current = 0
        setStatus("live")
      })
      source.addEventListener("food.event", (event) => {
        const data = JSON.parse((event as MessageEvent).data) as FoodLiveEvent
        lastIdRef.current = data.cursor
        setCursor(data.cursor)
        attemptRef.current = 0
        setStatus("live")
        onEventRef.current?.(data)
      })
      source.addEventListener("replayTruncated", () => {
        onResyncRef.current?.()
      })
      source.onerror = () => {
        source?.close()
        source = null
        if (stopped) return
        setStatus("reconnecting")
        const delay = BACKOFFS[Math.min(attemptRef.current, BACKOFFS.length - 1)]
        attemptRef.current += 1
        timer = window.setTimeout(connect, delay)
      }
    }
    connect()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      source?.close()
    }
  }, [companyId, enabled])

  return { status, cursor }
}
