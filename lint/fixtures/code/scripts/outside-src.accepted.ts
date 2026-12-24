import * as Fs from "node:fs/promises"

export const read = async (path: string): Promise<string> => {
  try {
    return await Fs.readFile(path, "utf8")
  } catch (error) {
    console.error(process.pid, new Date(), Math.random())
    throw error
  }
}

export const started = await Promise.resolve(import.meta.env)
