/**
 * Every import is `import * as Name from "..."`, so each use of a name says which module it comes from. The options name
 * the exceptions.
 */
import * as Schema from "effect/Schema"
import type * as Rule from "./Rule.ts"

/** The rule's options: the modules whose named imports are allowed, each with the names. */
const Options = Schema.Array(
  Schema.Struct({ allowedNamedImports: Schema.Record(Schema.String, Schema.Array(Schema.String)) })
)
const decodeOptions = Schema.decodeUnknownSync(Options)

export const rule: Rule.Rule = {
  // oxlint refuses options for a rule that names no schema for them; Options above is that schema.
  meta: { schema: false },
  create: (context) => {
    const allowed = new Map(Object.entries(decodeOptions(context.options)[0]?.allowedNamedImports ?? {}))
    const refuseImport = (node: Rule.Node): void => {
      context.report({ node, message: 'Import the module as a namespace: import * as Name from "...".' })
    }
    const refuseReExport = (node: Rule.Node): void => {
      context.report({ node, message: "Do not re-export. Import each name from the module that defines it." })
    }

    return {
      ImportDeclaration(node) {
        const names = allowed.get(node.source.value) ?? []
        const accepted = node.specifiers.every(
          (specifier) =>
            specifier.type === "ImportNamespaceSpecifier" ||
            (specifier.type === "ImportSpecifier" &&
              names.includes(
                specifier.imported.type === "Literal" ? specifier.imported.value : specifier.imported.name
              ))
        )
        // An import without a name runs a module for its side effects.
        if (node.specifiers.length === 0 || !accepted) refuseImport(node)
      },
      ExportNamedDeclaration(node) {
        if (node.source !== null) refuseReExport(node)
      },
      ExportAllDeclaration: refuseReExport,
      ImportExpression: refuseImport,
      TSImportType: refuseImport,
      TSImportEqualsDeclaration(node) {
        if (node.moduleReference.type === "TSExternalModuleReference") refuseImport(node)
      }
    }
  }
}
