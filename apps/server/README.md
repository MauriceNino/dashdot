# Dashdot server

The backend of Dashdot: it collects the data of the host and serves it, together with the frontend
(`apps/view`), over HTTP and socket.io. For users, see the
[installation docs](../docs/content/docs/installation).

## Roles

The same bundle (`dist/index.cjs`) runs in one of three roles, chosen by `DASHDOT_ROLE`
(`packages/config-loader/src/role.ts`):

| Role               | Collects | Serves | Needs                                    |
| ------------------ | -------- | ------ | ---------------------------------------- |
| `single` (default) | yes      | yes    | full access to the host (privileged)     |
| `agent`            | yes      | no     | full access to the host, no port         |
| `web`              | no       | yes    | nothing: any user, read-only file system |

`agent` and `web` together are the [hardened setup](../docs/content/docs/installation/hardened.mdx):
the part with access to the host has no network port, and the part with a port has no access to the
host.

```mermaid
flowchart LR
  subgraph single
    L1[LocalSource] --> W1[web server]
  end
  subgraph hardened
    L2[LocalSource] --> A[agent server] -- "Unix socket (NDJSON)" --> C[AgentClient] --> W2[web server]
  end
  W1 & W2 -- "HTTP, socket.io" --> B[browser / API]
```

## Code

| File                    | What it does                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `src/index.ts`          | Entry point: loads the config, prints the banner, starts the role, handles shutdown                    |
| `src/data-source.ts`    | `DataSource`, the interface between collecting and serving the data                                    |
| `src/local-source.ts`   | `DataSource` that collects the data itself (`single` and `agent`)                                      |
| `src/web.ts`            | Express and socket.io server, serves any `DataSource` (`single` and `web`)                             |
| `src/agent.ts`          | Runs the agent role: `LocalSource` + agent server                                                      |
| `src/agent/protocol.ts` | Messages between agent and web server, parsing and line splitting                                      |
| `src/agent/server.ts`   | Agent side of the socket: streams a `DataSource` to the connected web servers                          |
| `src/agent/client.ts`   | Web side of the socket: `AgentClient`, a `DataSource` fed by the agent                                 |
| `src/static-info.ts`    | Hardware info that rarely changes (OS, CPU, drives, speed test results, ...)                           |
| `src/dynamic-info.ts`   | Polled metrics (`LazyObservable`): only collected while subscribed, unless background collection is on |
| `src/data/*`            | Reading the single metrics from the host                                                               |
| `src/config/*`          | Loading the config, syncing detected devices to the config file                                        |

The web server does not know where its data comes from: it only talks to a `DataSource`. Both
implementations replay the buffered history of a metric to each new subscriber, so a freshly opened
dashboard shows full charts right away. In the hardened setup, that history is kept by the web
server (`MetricHistory` in `AgentClient`), not sent again by the agent.

## Agent protocol

Defined in `src/agent/protocol.ts`, version `PROTOCOL_VERSION` (currently `1`).

- **Transport:** a Unix socket, by default `/run/dashdot/agent.sock` (`DASHDOT_AGENT_SOCKET`), mode
  `0666`. Who can connect is decided by who can reach the path (in Docker: who mounts the volume).
- **Direction:** the agent sends, the web server only reads. Any byte from the web server closes
  the connection.
- **Format:** newline-delimited JSON, one message per line.

| Message  | When                               | Content                                                                                                   |
| -------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `hello`  | first message on every connection  | `protocol`, `version`, `buildhash`, `config` (without the `server` section)                               |
| `static` | after `hello`, and on every change | the hardware info (`HardwareInfo`, without the config); `os.uptime` is the uptime at the time it was sent |
| `load`   | for every value of a metric        | `metric` (`cpu`, `ram`, `storage`, `network`, `gpu`) and `data`                                           |

After `static`, the agent sends the latest buffered value of each metric (if any), then the new
values. It does not send the whole history: the web server builds its own, and the history could
exceed `maxBufferedBytes` at once. After the web server restarted, the charts fill up again from that
latest value on. The latest value matters for slow metrics: storage is only polled every minute.

The agent collects all the time if `server.enable_background_stats_collection` is enabled in its
config (the default). Otherwise, it collects while a web server is connected, which is usually all
the time too.

### Lifecycle

```mermaid
sequenceDiagram
  participant W as web server (AgentClient)
  participant A as agent
  W->>A: connect
  A->>W: hello
  A->>W: static
  A->>W: load (latest values, then live values)
  Note over W,A: agent restarts
  W->>A: reconnect with backoff (1 s up to 30 s)
  A->>W: hello
```

The web server serves nothing while it is not connected to the agent: the API returns `503`, and the
frontend gets `agent-status` with `connected: false` and shows an error instead of outdated data.
On every (re)connection, the web server starts with an empty history.

### Limits

What a peer can do to the other, if it is compromised:

- The agent accepts at most 4 connections (`maxClients`) and drops a web server that does not read
  its data (more than 1 MiB waiting, `maxBufferedBytes`), so that it does not buffer the data
  endlessly.
- The agent never reads anything from the web server.
- The web server closes the connection on a message larger than 16 MiB, invalid JSON, an unknown
  message type, a wrong protocol version or a second `hello`, then reconnects.

## Frontend events (socket.io)

| Event                                                              | Content                                                                    |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `static-info`                                                      | `ServerInfo`: the hardware info with the config                            |
| `cpu-load`, `ram-load`, `storage-load`, `network-load`, `gpu-load` | one value of the metric, the history first                                 |
| `agent-status`                                                     | only in the `web` role: `{ connected }`, on connection and on every change |

## Config

`single` and `agent` load the whole config and write the config file. `web` loads its own config
without writing a config file, and only uses its `server` section (port, routing path,
integrations). Everything else comes from the agent's `hello`.

## Development

```sh
yarn dev            # single
yarn dev:hardened   # agent and web, socket in tmp/agent.sock
yarn test
```
