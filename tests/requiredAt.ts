export function requiredAt<T>(items: readonly T[], index: number) {
  const item = items[index]
  if (item === undefined) throw new Error(`Missing item at index ${index} of ${items.length}`)
  return item
}
