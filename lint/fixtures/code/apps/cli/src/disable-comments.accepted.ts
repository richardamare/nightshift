// oxlint-disable-next-line no-debugger -- this example needs the statement
debugger

// Prose that mentions oxlint-disable after its first word is not a disable comment.
export const inString = "// oxlint-disable"

export const inTemplate = `/* oxlint-disable */`

export const inPattern = /oxlint-disable/

// Prose that mentions @ts-nocheck after its first word switches nothing off.
