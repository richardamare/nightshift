type Name = string

// A leading underscore says that a parameter is there for its position only.
export const second = (_first: Name, value: Name): Name => value
