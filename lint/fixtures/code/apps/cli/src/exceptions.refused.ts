export const thrown = (): never => {
  throw new Error("refused") // expect: nightshift(effect-only)
}

export const caught = (text: string): string => {
  try { // expect: nightshift(effect-only)
    return new URL(text).host
  } catch {
    return text
  }
}

export const cleaned = (run: () => void, clean: () => void): void => {
  try { // expect: nightshift(effect-only)
    run()
  } finally {
    clean()
  }
}
