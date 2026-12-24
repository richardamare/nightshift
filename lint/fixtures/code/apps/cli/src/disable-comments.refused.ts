// expect-next-line: directive
// oxlint-disable-next-line
debugger

// expect-next-line: directive
// oxlint-disable-next-line no-debugger
debugger

// expect-next-line: directive
debugger // oxlint-disable-line

// expect-next-line: directive
// oxlint-disable-next-line -- a reason without a rule
debugger

// expect-next-line: directive
// oxlint-disable-next-line , -- a comma is not a rule
debugger

// expect-next-line: directive
/* oxlint-disable-next-line no-debugger -- */
debugger

export const examples = 1
