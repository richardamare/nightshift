/** Every failure of a command as the one sentence a person reads. A new error does not compile until it has one. */
import * as Match from "effect/Match"
import type * as Listener from "@/server/Listener.ts"
import * as Settings from "@/settings/Settings.ts"
import type * as Database from "@/store/Database.ts"

export type Failure = Settings.SettingWrong | Database.FolderNotMade | Database.NotOpened | Listener.PortInUse

export const of = (failure: Failure): string =>
  Match.valueTags(failure, {
    SettingWrong: ({ setting }) =>
      setting === "NIGHTSHIFT_PORT"
        ? `NIGHTSHIFT_PORT must be a whole number from ${Settings.ports.minimum} to ${Settings.ports.maximum}.`
        : "Set NIGHTSHIFT_HOME to the data folder, because HOME is not set.",
    DataFolderNotMade: ({ folder }) =>
      `The data folder ${folder} cannot be made, so check NIGHTSHIFT_HOME and the permissions above it.`,
    DatabaseNotOpened: ({ file, reason }) => `The database ${file} cannot be opened: ${reason}.`,
    PortInUse: ({ port }) => `Port ${port} is in use, so stop what listens on it or set NIGHTSHIFT_PORT to another.`
  })
