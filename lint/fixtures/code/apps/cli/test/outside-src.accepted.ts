import * as BunShell from "bun"

export const run = async (): Promise<string> => {
  if (process.versions.bun === undefined) throw new Error("not Bun")
  return await BunShell.$`echo ${JSON.stringify(Date.now())}`.text()
}
