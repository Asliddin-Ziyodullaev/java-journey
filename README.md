<p align="center"><img src="docs/logo.svg" width="88" alt="java-lab"></p>

<h1 align="center">java-lab</h1>

<p align="center"><code>uz.az.javalab</code> · English · O'zbekcha (<a href="README.uz.md">README</a>)</p>

<p align="center">
  <a href="https://github.com/Asliddin-Ziyodullaev/java-journey/actions/workflows/ci.yml"><img src="https://github.com/Asliddin-Ziyodullaev/java-journey/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/java-17%2B-ED8B00.svg" alt="Java 17+">
</p>

An interactive lab for learning how the JVM really works: the heap and its generations, the String pool, garbage collection, threads, CPU usage and `volatile`. One small Ktor server and a plain HTML/JS page: no build step for the UI and no database.

Most sections are not animations of a textbook picture. They run **real experiments on the JVM that serves the page** and show the numbers it reports (MXBeans, GC notifications, `identityHashCode`, thread CPU time).

## Features

| # | Section | Data source |
|---|---|---|
| 1 | **JVM map**: heap (Eden, Survivor, Old, String pool), Metaspace, code cache, thread stacks; what lives in each area, typical errors and flags; 14 FAQ items | live MXBean numbers |
| 2 | **Stack and heap**: three small programs stepped line by line: references, pass-by-value, recursion; objects that become garbage are marked | teaching model |
| 3 | **String pool**: 11 experiments (literals, `new`, `intern()`, compile-time constants, `final`, compact strings, the `Integer` cache). Guess first, then see the result and a memory diagram | **real JVM**: `==` results, `identityHashCode`, shared `byte[]` |
| 4 | **GC simulator**: allocate and link objects, drop references, run Minor GC (mark → copy → clear) and Full GC (mark → sweep → compact), watch promotion | teaching model |
| 5 | **Live JVM**: memory pools, a two-minute chart and a table of GC events; generate garbage, retain memory (a leak), allocate humongous arrays, call `System.gc()` | **real JVM**: `MemoryPoolMXBean`, GC notifications |
| 6 | **Threads and CPU**: per-core load, CPU capacity, every thread's state and CPU share on a timeline; CPU-bound, IO, single-lock, thread pool and deadlock scenarios; a race-condition contest (`count++` / `volatile` / `synchronized` / `AtomicInteger` / `LongAdder`); a `volatile` visibility experiment with a cache/register diagram | **real JVM**: `ThreadMXBean`, `OperatingSystemMXBean`, real threads |

- Two UI languages: Uzbek and English (switch in the header or open with `?lang=en`; the choice is remembered)
- Light and dark theme
- Live updates over a WebSocket

## Getting started

Requires JDK 17 or newer. Gradle is downloaded by the wrapper.

```bash
git clone https://github.com/Asliddin-Ziyodullaev/java-journey.git && cd java-journey
./gradlew run
```

Open http://127.0.0.1:7001

To use another port:

```bash
JAVA_LAB_PORT=8080 ./gradlew run
```

### JVM flags

`./gradlew run` starts the lab with:

| Flag | Why |
|---|---|
| `-Xms64m -Xmx256m` | A small heap makes GC run often, so it's easy to watch |
| `-XX:+UseG1GC` | The sections describe G1's regions, humongous objects and pauses |
| `--add-opens java.base/java.lang=ALL-UNNAMED` | Lets the String section read a String's internal `byte[]` and `coder` (teaching only) |

The `volatile` experiment stops a thread that never sees the flag with the deprecated `Thread.stop()`. It works on Java 17–19. On Java 20+ that call throws, and the stuck reader thread is left running (as a daemon) until you restart the lab.

## How it works

```
src/main/kotlin/.../Main.kt           Ktor server: static files, REST API, /ws
src/main/kotlin/.../JvmMonitor.kt     MXBean snapshots every 400 ms, GC notifications, load generators
src/main/java/.../StringLab.java      String experiments (in Java, so javac's constant rules apply), uz/en texts
src/main/kotlin/.../Strings.kt        turns experiment results into diagram data (pool / heap / cache, byte[])
src/main/java/.../ConcurrencyLab.java race-condition and volatile experiments (Java memory model)
src/main/kotlin/.../ThreadLab.kt      thread scenarios, pool, deadlock, thread/CPU sampling every 0.5 s
src/main/resources/web/               the UI: core.js (shared helpers, language), map.js, stepper.js,
                                      strings.js, gcsim.js, live.js, threads.js, sj.css
```

### API

| Method | Path | |
|---|---|---|
| GET | `/api/jvm` | JVM version, GC names, heap limits |
| GET | `/api/strings?lang=uz\|en` | runs the String experiments |
| GET | `/api/live` | current memory snapshot |
| POST | `/api/live/churn?mb=N` | allocate N MB/s of short-lived garbage |
| POST | `/api/live/retain?mb=N` · `/release` | keep N MB reachable (a leak) · drop it |
| POST | `/api/live/humongous?mb=N` · `/garbage?mb=N` · `/gc` | humongous array · one-off garbage · `System.gc()` |
| GET | `/api/threads` · `/api/threads/history` | latest thread/CPU sample · last 2 minutes |
| POST | `/api/threads/set?kind=cpu\|io\|lock&n=N` | run N threads of a scenario |
| POST | `/api/threads/pool?size=N` · `/pool/submit?n=N` · `/pool/clear` | thread pool size · submit tasks · clear the queue |
| POST | `/api/threads/deadlock` · `/deadlock/resolve` · `/stop` | create · break a deadlock · stop all scenarios |
| POST | `/api/threads/race?threads=T&n=N` | race-condition contest |
| POST | `/api/threads/volatile` | visibility experiment |
| WS | `/ws` | `live` snapshots and `gc` events |

## Security

java-lab is a **local learning tool**. The server listens on `127.0.0.1` and has no authentication. Its API deliberately burns CPU, allocates memory and creates threads, so never expose it on a network. See [SECURITY.md](SECURITY.md).

## Contributing

Bug reports, new experiments and translations are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
