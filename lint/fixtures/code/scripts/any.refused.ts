export const explicit = (value: any): unknown => value // expect: typescript(no-explicit-any)

export const assigned = JSON.parse("1") // expect: typescript(no-unsafe-assignment)

export const member = () => JSON.parse("{}").name // expect: typescript(no-unsafe-member-access), typescript(no-unsafe-return)

export const called = () => JSON.parse("1")() // expect: typescript(no-unsafe-call), typescript(no-unsafe-return)

export const argued = (take: (value: string) => void): void => take(JSON.parse("1")) // expect: typescript(no-unsafe-argument)

export const narrowed = (value: string | number) => value as string // expect: typescript(no-unsafe-type-assertion)

// expect-next-line: typescript(ban-ts-comment)
// @ts-expect-error -- a reason does not allow it
export const expected: string = 1

// expect-next-line: typescript(ban-ts-comment)
// @ts-ignore
export const ignored: string = 1
