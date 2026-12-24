export const dot = () => Math.random() // expect: eslint(no-restricted-properties)
export const quoted = () => Math["random"]() // expect: eslint(no-restricted-properties)
export const { random } = Math // expect: eslint(no-restricted-properties)
