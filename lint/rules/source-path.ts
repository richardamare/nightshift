/**
 * A file of an app's src is imported as `@/folder/File.ts`. In src this refuses every relative import but that of a
 * `.json` file, which stands outside src. In the rest of the app it refuses a relative import that leads into src.
 * Everywhere in the app it refuses a `@/` path that steps through `.` or `..`, which would name a folder it is not in.
 */
import * as NodePath from "node:path"
import type * as Rule from "./Rule.ts"

/** The folder of the app that a file belongs to, as in `/repository/apps/cli`. */
const appFolder = /^.*\/apps\/[^/]+(?=\/)/

export const rule: Rule.Rule = {
  create: (context) => {
    const source = `${appFolder.exec(context.filename)?.[0]}/src/`
    const inSource = context.filename.startsWith(source)
    const refused = (from: string): boolean => {
      if (from.startsWith("@/")) return from.split("/").some((part) => part === "." || part === "..")
      if (!from.startsWith(".")) return false
      if (inSource) return !from.endsWith(".json")
      return `${NodePath.resolve(NodePath.dirname(context.filename), from)}/`.startsWith(source)
    }

    return {
      ImportDeclaration(node) {
        if (refused(node.source.value)) {
          context.report({ node, message: 'Import a file of src as "@/folder/File.ts".' })
        }
      }
    }
  }
}
