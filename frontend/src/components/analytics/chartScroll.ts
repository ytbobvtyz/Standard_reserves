import { useLayoutEffect, useRef } from 'react'

export function scrollChartToLatest(node: HTMLElement | null) {
  if (!node) {
    return
  }
  node.scrollLeft = node.scrollWidth
}

export function useScrollChartToLatest(signature: string) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    scrollChartToLatest(ref.current)
  }, [signature])
  return ref
}
