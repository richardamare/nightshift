/**
 * Refuses the ways around Effect that no built-in rule of oxlint covers: exceptions, `await`, the modules and
 * `import.meta` members of Bun and Node, and definite assignment assertions.
 */
import * as NodeModule from "node:module"
import type * as Rule from "./Rule.ts"

const isRuntimeModule = (source: string): boolean =>
  NodeModule.isBuiltin(source) || source === "bun" || /^(node|bun):/.test(source)

/** The name a member expression reads, when the source spells it out: `a.name` and `a["name"]`. */
const memberName = (node: Rule.AnyNode): string | undefined => {
  if (node.type !== "MemberExpression") return undefined
  if (node.property.type === "Literal") return String(node.property.value)
  return !node.computed && node.property.type === "Identifier" ? node.property.name : undefined
}

export const rule: Rule.Rule = {
  create: (context) => {
    const refuse = (node: Rule.Node, message: string): void => {
      context.report({ node, message })
    }
    const refuseAwait = (node: Rule.Node): void => {
      refuse(node, "Do not await. Use yield* inside Effect.gen.")
    }
    const checkModule = (node: Rule.Node, source: string): void => {
      if (isRuntimeModule(source)) {
        refuse(node, `"${source}" is a Bun or Node module. Use a module of effect or a platform layer.`)
      }
    }
    const checkDefinite = (node: Rule.Node & { readonly definite?: boolean }): void => {
      if (node.definite === true) {
        refuse(node, "Do not assert that a value is assigned. Give it a value or use Option.")
      }
    }

    return {
      ThrowStatement(node) {
        refuse(node, "Do not throw. Fail the Effect with a typed error.")
      },
      TryStatement(node) {
        refuse(node, "Do not use try. Use Effect.try and handle the typed error.")
      },
      AwaitExpression: refuseAwait,
      ForOfStatement(node) {
        if (node.await) refuseAwait(node)
      },
      VariableDeclaration(node) {
        if (node.kind === "await using") refuseAwait(node)
      },
      VariableDeclarator: checkDefinite,
      PropertyDefinition: checkDefinite,
      TSAbstractPropertyDefinition: checkDefinite,
      AccessorProperty: checkDefinite,
      TSAbstractAccessorProperty: checkDefinite,
      // Only a member read by a spelled-out name shows what is taken from import.meta, so other uses are refused.
      MetaProperty(node) {
        if (node.meta.name !== "import") return
        const member = memberName(node.parent)
        if (member === undefined || member === "env" || member === "require") {
          refuse(node, "Read only a named member of import.meta, and neither env nor require.")
        }
      },
      ImportDeclaration(node) {
        checkModule(node, node.source.value)
      },
      ExportNamedDeclaration(node) {
        if (node.source !== null) checkModule(node, node.source.value)
      },
      ExportAllDeclaration(node) {
        checkModule(node, node.source.value)
      },
      ImportExpression(node) {
        if (node.source.type === "Literal" && typeof node.source.value === "string") {
          checkModule(node, node.source.value)
        }
      },
      TSImportType(node) {
        checkModule(node, node.source.value)
      },
      TSImportEqualsDeclaration(node) {
        if (node.moduleReference.type === "TSExternalModuleReference") {
          checkModule(node, node.moduleReference.expression.value)
        }
      }
    }
  }
}
