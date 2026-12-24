// expect-next-line: directive
/// @ts-nocheck
// expect-next-line: directive
// @TS-NOCHECK

// The compiler obeys both comments, so it says nothing about the wrong type.
export const text: string = 1
