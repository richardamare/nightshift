/**
 * What the files of observability/ promise, read without a container. Each rule is a list of what breaks it: it has
 * none for the files as they are, and one for a file that is broken on purpose.
 */
import { assert, describe, it } from "@effect/vitest"
import * as Schema from "effect/Schema"

const folder = `${import.meta.dirname}/../../observability`

const Compose = Schema.Struct({
  services: Schema.Record(
    Schema.String,
    Schema.Struct({
      image: Schema.String,
      ports: Schema.optionalKey(Schema.Array(Schema.String)),
      environment: Schema.optionalKey(Schema.Record(Schema.String, Schema.String))
    })
  )
})

const Datasources = Schema.Struct({ datasources: Schema.Array(Schema.Struct({ uid: Schema.String })) })

const Jaeger = Schema.Struct({ connectors: Schema.Struct({ span_metrics: Schema.Unknown }) })

const Source = Schema.Struct({ uid: Schema.String })
const Query = Schema.Struct({ query: Schema.String })
const Target = Schema.Struct({ datasource: Source, expr: Schema.String })
const Dashboard = Schema.Struct({
  templating: Schema.Struct({ list: Schema.Array(Schema.Struct({ datasource: Source, query: Query })) }),
  panels: Schema.Array(Schema.Struct({ datasource: Source, targets: Schema.Array(Target) }))
})

const yaml = async <A>(schema: Schema.Decoder<A>, file: string): Promise<A> =>
  Schema.decodeUnknownSync(schema)(Bun.YAML.parse(await Bun.file(`${folder}/${file}`).text()))

const compose = await yaml(Compose, "compose.yaml")
const datasources = await yaml(Datasources, "grafana/datasources.yaml")
const jaeger = await yaml(Jaeger, "jaeger.yaml")
const dashboard = Schema.decodeSync(Schema.fromJsonString(Dashboard))(
  await Bun.file(`${folder}/grafana/nightshift.json`).text()
)

type Services = (typeof Compose.Type)["services"]

const unpinned = (services: Services) =>
  Object.values(services)
    .map((service) => service.image)
    .filter((image) => !/^[^:@]+:v?\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/.test(image))

const reachable = (services: Services) =>
  Object.values(services)
    .flatMap((service) => service.ports ?? [])
    .filter((port) => !port.startsWith("127.0.0.1:"))

// What keeps others from administering Grafana and from reading it through a web page, and what keeps it from sending
// anything out.
const protections = {
  GF_AUTH_ANONYMOUS_ORG_ROLE: "Editor",
  GF_AUTH_DISABLE_LOGIN_FORM: "true",
  GF_AUTH_BASIC_ENABLED: "false",
  GF_SERVER_DOMAIN: "127.0.0.1",
  GF_SERVER_ENFORCE_DOMAIN: "true",
  GF_ANALYTICS_REPORTING_ENABLED: "false",
  GF_ANALYTICS_CHECK_FOR_UPDATES: "false",
  GF_ANALYTICS_CHECK_FOR_PLUGIN_UPDATES: "false",
  GF_NEWS_NEWS_FEED_ENABLED: "false",
  GF_SECURITY_DISABLE_GRAVATAR: "true",
  GF_PLUGINS_PREINSTALL_DISABLED: "true",
  GF_PLUGINS_PLUGIN_ADMIN_ENABLED: "false",
  GF_PLUGINS_PUBLIC_KEY_RETRIEVAL_DISABLED: "true",
  GF_SNAPSHOTS_EXTERNAL_ENABLED: "false",
  GF_UNIFIED_ALERTING_ENABLED: "false"
}

/** The names of the protections that Grafana does not have. */
const unprotected = (services: Services) =>
  Object.entries(protections)
    .filter(([name, value]) => services["grafana"]?.environment?.[name] !== value)
    .map(([name]) => name)

/** The uids of data sources that a dashboard names and no data source has. */
const unknownUids = (sources: ReadonlyArray<typeof Source.Type>) => {
  const known = new Set(datasources.datasources.map((datasource) => datasource.uid))
  return sources.map((source) => source.uid).filter((uid) => !known.has(uid))
}

// Points are further apart the longer the shown time is, so a fixed time to look back would miss what ran between two.
const fixedWindows = (texts: ReadonlyArray<string>) => texts.filter((text) => /\[\d|offset \d/.test(text))

// An id as a dimension or in a query would make a series for each run or trace.
const ids = (texts: ReadonlyArray<string>) => texts.filter((text) => /(trace|span|run|message)[._]?id/i.test(text))

const connector = JSON.stringify(jaeger.connectors.span_metrics)
const sources = [
  ...dashboard.templating.list.map((variable) => variable.datasource),
  ...dashboard.panels.flatMap((panel) => [panel.datasource, ...panel.targets.map((target) => target.datasource)])
]
const queries = [
  ...dashboard.templating.list.map((variable) => variable.query.query),
  ...dashboard.panels.flatMap((panel) => panel.targets.map((target) => target.expr))
]

/** The services with one of them changed. */
const changed = (name: string, change: Partial<Services[string]>): Services => ({
  ...compose.services,
  [name]: { image: "", ...compose.services[name], ...change }
})

describe("observability", () => {
  it("names each image by its version and digest", () => {
    assert.deepStrictEqual(unpinned(compose.services), [])
    assert.deepStrictEqual(unpinned(changed("jaeger", { image: "jaegertracing/jaeger:2.23.0" })), [
      "jaegertracing/jaeger:2.23.0"
    ])
  })

  it("puts each port on 127.0.0.1", () => {
    assert.deepStrictEqual(reachable(compose.services), [])
    assert.deepStrictEqual(reachable(changed("grafana", { ports: ["4748:3000"] })), ["4748:3000"])
  })

  it("names data sources that exist", () => {
    assert.isNotEmpty(sources)
    assert.deepStrictEqual(unknownUids(sources), [])
    assert.deepStrictEqual(unknownUids([...sources, { uid: "other" }]), ["other"])
  })

  it("looks back as far as its points are apart", () => {
    assert.deepStrictEqual(fixedWindows(queries), [])
    const fixed = ["increase(calls[1m])", "calls offset 5m"]
    assert.deepStrictEqual(fixedWindows(fixed), fixed)
  })

  it("keeps every protection of Grafana", () => {
    assert.deepStrictEqual(unprotected(compose.services), [])
    const environment = { ...protections, GF_AUTH_ANONYMOUS_ORG_ROLE: "Admin", GF_AUTH_BASIC_ENABLED: "true" }
    assert.deepStrictEqual(unprotected(changed("grafana", { environment })), [
      "GF_AUTH_ANONYMOUS_ORG_ROLE",
      "GF_AUTH_BASIC_ENABLED"
    ])
  })

  it("counts and asks by no id", () => {
    assert.deepStrictEqual(ids([connector, ...queries]), [])
    const dimension = `{"dimensions":[{"name":"runId"}]}`
    const query = `sum by (trace_id) (calls)`
    assert.deepStrictEqual(ids([dimension, query]), [dimension, query])
  })
})
