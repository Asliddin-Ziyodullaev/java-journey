# java-lab — JVM xotira laboratoriyasi

[English](README.md) · **O'zbekcha**

Java heap, stack, String pool va Garbage Collector'ni ko'z bilan ko'rib o'rganish uchun modul.
UI ikki tilda: o'zbekcha va inglizcha (header'dagi **UZ / EN**, yoki `?lang=en`).

```bash
./gradlew run      # http://127.0.0.1:7001  (port: JAVA_LAB_PORT)
./gradlew test
```

`run` JVM'ni `-Xmx256m -XX:+UseG1GC` bilan ishga tushiradi (kichik heap'da GC tez-tez ishlaydi va yaxshi ko'rinadi).
Yana `--add-opens java.base/java.lang=ALL-UNNAMED` beriladi: shu orqali String ichidagi `byte[]` va `coder` ko'rsatiladi.

## Bo'limlar

| # | Bo'lim | Ma'lumot manbasi |
|---|---|---|
| 1 | **JVM xaritasi** — heap (Eden, S0/S1, Old, String pool), Metaspace, Code cache, thread stack'lari; har blok uchun izoh, xatolar, flag'lar; 14 ta savol-javob | jonli MXBean raqamlari |
| 2 | **Stack va Heap** — 3 ta dastur qatorma-qator: havolalar, pass-by-value, rekursiya; axlatga aylangan obyektlar belgilanadi | o'quv modeli |
| 3 | **String pool** — 11 ta tajriba (literal, `new`, `intern()`, compile-time konstanta, `final`, compact strings, Integer keshi): avval taxmin, keyin natija va xotira diagrammasi | **haqiqiy JVM**: `==` natijalari, `identityHashCode`, umumiy `byte[]` |
| 4 | **GC simulyatori** — obyekt yaratish/bog'lash, havolani uzish, Minor GC (mark → copy → clear), Full GC (mark → sweep → compact), promotion, sikl ssenariysi | o'quv modeli |
| 5 | **Jonli JVM** — hovuzlar, 2 daqiqalik grafik, GC hodisalari jadvali; axlat oqimi, ushlab turish (leak), humongous massiv, `System.gc()` | **haqiqiy JVM**: MemoryPoolMXBean, GarbageCollectionNotification |
| 6 | **Thread'lar va CPU** — yadrolar yuklamasi, CPU sig'imi, har thread'ning holati va CPU ulushi vaqt chizig'ida; ssenariylar: CPU-bound, IO, bitta qulf, thread pool, deadlock; race condition (count++ / volatile / synchronized / Atomic / LongAdder); volatile ko'rinuvchanlik tajribasi va kesh/registr diagrammasi | **haqiqiy JVM**: ThreadMXBean, OperatingSystemMXBean, real thread'lar |

## Fayllar

```
src/main/java/.../ConcurrencyLab.java  race condition va volatile tajribalari (Java xotira modeli)
src/main/kotlin/.../ThreadLab.kt      thread ssenariylari, pool, deadlock, har 0.5 s da thread/CPU o'lchovi
src/main/java/.../StringLab.java      String tajribalari (Java'da — javac konstanta qoidalari uchun), uz/en matnlar
src/main/kotlin/.../Strings.kt        tajriba natijalarini diagramma uchun tayyorlash (pool / heap / cache, byte[])
src/main/kotlin/.../JvmMonitor.kt     MXBean snapshot'lari, GC notification'lari, yuklama generatori
src/main/kotlin/.../Main.kt           Ktor server: REST + /ws
src/main/resources/web/               UI: core.js (umumiy, til), map.js, stepper.js, strings.js, gcsim.js, live.js, threads.js
```

## API

`GET /api/jvm`, `GET /api/strings?lang=uz|en`, `GET /api/live`,
`POST /api/live/churn?mb=N`, `POST /api/live/retain?mb=N`, `POST /api/live/humongous?mb=N`,
`GET /api/threads`, `GET /api/threads/history`, `POST /api/threads/set?kind=cpu|io|lock&n=N`, `POST /api/threads/pool?size=N`,
`POST /api/threads/pool/submit?n=N`, `POST /api/threads/deadlock`, `POST /api/threads/stop`, `POST /api/threads/race?threads=&n=`, `POST /api/threads/volatile`,
`POST /api/live/release`, `POST /api/live/garbage?mb=N`, `POST /api/live/gc`, `WS /ws` (`live`, `gc` hodisalari).

## Litsenziya / License

MIT — [LICENSE](LICENSE)
