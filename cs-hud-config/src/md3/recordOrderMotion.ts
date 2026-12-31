export type RecordPositions = Map<string, number>

const activeReorderAnimations = new WeakMap<HTMLElement, Animation>()

export function captureRecordPositions(list: HTMLElement | null): RecordPositions {
  const positions: RecordPositions = new Map()
  list?.querySelectorAll<HTMLElement>('[data-record-id]').forEach(item => {
    const id = item.dataset.recordId
    if (id) positions.set(id, item.getBoundingClientRect().top)
  })
  return positions
}

export function animateRecordReorder(
  list: HTMLElement | null,
  previousPositions: RecordPositions,
  movedId: string,
) {
  if (!list || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  list.querySelectorAll<HTMLElement>('[data-record-id]').forEach(item => {
    const id = item.dataset.recordId
    const previousTop = id ? previousPositions.get(id) : undefined
    if (!id || previousTop === undefined) return

    const deltaY = previousTop - item.getBoundingClientRect().top
    const isMovedItem = id === movedId
    if (Math.abs(deltaY) < 0.5 && !isMovedItem) return

    activeReorderAnimations.get(item)?.cancel()
    const direction = Math.sign(deltaY) || 1
    const animation = item.animate(
      isMovedItem
        ? [
            { translate: `0 ${deltaY}px`, scale: '.985', offset: 0 },
            { translate: `0 ${-direction * 2}px`, scale: '1.006', offset: 0.68 },
            { translate: '0 0', scale: '1', offset: 1 },
          ]
        : [
            { translate: `0 ${deltaY}px`, offset: 0 },
            { translate: '0 0', offset: 1 },
          ],
      {
        duration: isMovedItem ? 480 : 380,
        easing: 'cubic-bezier(.2, 0, 0, 1)',
        fill: 'both',
      },
    )

    activeReorderAnimations.set(item, animation)
    animation.onfinish = () => {
      if (activeReorderAnimations.get(item) !== animation) return
      activeReorderAnimations.delete(item)
      animation.cancel()
    }
  })
}
