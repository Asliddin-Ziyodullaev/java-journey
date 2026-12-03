package uz.az.javalab

import kotlinx.serialization.Serializable
import java.lang.management.ManagementFactory
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.LongAdder
import java.util.concurrent.locks.ReentrantLock

@Serializable
data class ThreadRow(
    val id: Long,
    val name: String,
    /** cpu / io / lock / pool / deadlock / race / volatile / jvm */
    val kind: String,
    val state: String,
    /** CPU used by this thread in the last interval: 100 = one full core. */
    val cpu: Double,
    val lock: String? = null,
    val lockOwner: String? = null,
    val deadlocked: Boolean = false,
    val daemon: Boolean = false,
)

@Serializable
data class PoolInfo(val size: Int, val active: Int, val queued: Int, val completed: Long)

@Serializable
data class ThreadSnap(
    val ts: Long,
    val cores: Int,
    /** Share of the whole machine used by this JVM (0..100). */
    val processCpu: Double,
    /** Load of the whole machine, all programs (0..100). */
    val systemCpu: Double,
    val loadAvg: Double,
    val threads: List<ThreadRow>,
    /** Work units per second. 1 unit ≈ 10 ms of one core's work, so 100 units/s ≈ 1 core. */
    val work: Map<String, Double>,
    val config: Map<String, Int>,
    val pool: PoolInfo?,
    val peakThreads: Int,
)

@Serializable
data class RaceRow(val variant: String, val code: String, val expected: Long, val actual: Long, val ms: Long)

@Serializable
data class VisRow(val variant: String, val saw: Boolean, val reactMicros: Long, val iterations: Long, val stopped: Boolean)

/**
 * Threads lab: starts real threads and every 0.5 s samples the state and CPU time
 * of all JVM threads (ThreadMXBean).
 */
class ThreadLab {
    val cores = Runtime.getRuntime().availableProcessors()
    private val os = ManagementFactory.getOperatingSystemMXBean() as com.sun.management.OperatingSystemMXBean
    private val tb = ManagementFactory.getThreadMXBean()

    private class Group(val threads: List<Thread>, val running: AtomicBoolean)
    private val groups = ConcurrentHashMap<String, Group>()
    private val work = ConcurrentHashMap<String, LongAdder>()
    private val config = ConcurrentHashMap<String, Int>()
    /** All threads of the "lock" scenario compete for this one monitor. */
    private val sharedMonitor = Any()
    @Volatile private var sink = 0.0

    @Volatile private var pool: ThreadPoolExecutor? = null
    private val poolSeq = AtomicInteger()
    private var deadlock: List<Thread> = emptyList()

    /** 1 work unit ≈ 10 ms of one core's work (calibrated at startup). */
    private val unitIters: Int = calibrate()

    private var lastCpu = HashMap<Long, Long>()
    private var lastTs = System.nanoTime()
    private val lastWork = HashMap<String, Long>()
    private val history = ArrayDeque<ThreadSnap>()
    @Volatile var latest: ThreadSnap? = null
        private set
    private val busy = AtomicBoolean(false)

    init {
        if (tb.isThreadCpuTimeSupported) tb.isThreadCpuTimeEnabled = true
    }

    fun start() {
        Thread({
            while (true) {
                runCatching { sample() }
                Thread.sleep(500)
            }
        }, "sampler").apply { isDaemon = true }.start()
    }

    fun history(): List<ThreadSnap> = synchronized(history) { history.toList() }

    // ------------------------------------------------------------------ scenarios

    fun setThreads(kind: String, n: Int) {
        val max = when (kind) { "cpu" -> cores * 3; "io" -> 64; "lock" -> 16; else -> throw IllegalArgumentException(kind) }
        val count = n.coerceIn(0, max)
        synchronized(groups) {
            groups.remove(kind)?.let { g -> g.running.set(false); g.threads.forEach { it.interrupt() } }
            config[kind] = count
            if (count == 0) return
            val running = AtomicBoolean(true)
            val adder = work.getOrPut(kind) { LongAdder() }
            val threads = (1..count).map { i ->
                Thread({ loop(kind, running, adder) }, "lab-$kind-$i").apply { isDaemon = true }
            }
            groups[kind] = Group(threads, running)
            threads.forEach { it.start() }
        }
    }

    private fun loop(kind: String, running: AtomicBoolean, adder: LongAdder) {
        try {
            while (running.get()) when (kind) {
                // Pure computation: the thread is always RUNNABLE and keeps one core 100% busy.
                "cpu" -> { spin(unitIters); adder.increment() }
                // "Waiting for network/disk": the thread sleeps (TIMED_WAITING) and uses almost no CPU.
                "io" -> { Thread.sleep(300); spin(unitIters / 5); adder.increment() }
                // All queue for one lock: only one runs at a time, the rest are BLOCKED.
                "lock" -> { synchronized(sharedMonitor) { spin(unitIters * 3) }; adder.add(3) }
            }
        } catch (_: InterruptedException) {
        }
    }

    fun setPool(size: Int) {
        val n = size.coerceIn(0, cores * 3)
        synchronized(this) {
            config["pool"] = n
            val p = pool
            when {
                n == 0 -> { p?.shutdownNow(); pool = null }
                p == null -> pool = ThreadPoolExecutor(n, n, 30, TimeUnit.SECONDS, LinkedBlockingQueue()) { r ->
                    Thread(r, "lab-pool-${poolSeq.incrementAndGet()}").apply { isDaemon = true }
                }.also { it.prestartAllCoreThreads() }
                n > p.corePoolSize -> { p.maximumPoolSize = n; p.corePoolSize = n; p.prestartAllCoreThreads() }
                else -> { p.corePoolSize = n; p.maximumPoolSize = n }
            }
        }
    }

    /** Each task ≈ 150 ms of CPU work. */
    fun submit(n: Int) {
        val p = pool ?: return
        val adder = work.getOrPut("pool") { LongAdder() }
        repeat(n.coerceIn(1, 1000)) { p.execute { spin(unitIters * 15); adder.add(15) } }
    }

    fun clearQueue() { pool?.queue?.clear() }

    /** Classic deadlock: A holds lock A and waits for B, while B holds lock B and waits for A. */
    @Synchronized fun startDeadlock() {
        if (deadlock.any { it.isAlive }) return
        val a = ReentrantLock()
        val b = ReentrantLock()
        fun worker(name: String, first: ReentrantLock, second: ReentrantLock) = Thread({
            try {
                first.lockInterruptibly()
                try {
                    Thread.sleep(300) // give the other thread time to take its own lock
                    second.lockInterruptibly()
                    second.unlock()
                } finally { first.unlock() }
            } catch (_: InterruptedException) {
            }
        }, name).apply { isDaemon = true }
        deadlock = listOf(worker("lab-deadlock-A", a, b), worker("lab-deadlock-B", b, a))
        deadlock.forEach { it.start() }
    }

    @Synchronized fun resolveDeadlock() { deadlock.forEach { it.interrupt() } }

    fun stopAll() {
        listOf("cpu", "io", "lock").forEach { setThreads(it, 0) }
        setPool(0)
        resolveDeadlock()
    }

    fun race(threads: Int, n: Int): List<RaceRow>? = exclusive {
        ConcurrencyLab.race(threads.coerceIn(1, cores * 2), n.coerceIn(1000, 5_000_000))
            .map { RaceRow(it.variant, it.code, it.expected, it.actual, it.ms) }
    }

    fun visibility(): List<VisRow>? = exclusive {
        listOf(false, true).map { v ->
            ConcurrencyLab.visibility(v, 700, 1500).let { VisRow(it.variant, it.saw, it.reactMicros, it.iterations, it.stopped) }
        }
    }

    private fun <T> exclusive(block: () -> T): T? {
        if (!busy.compareAndSet(false, true)) return null
        try { return block() } finally { busy.set(false) }
    }

    // ------------------------------------------------------------------ sampling

    private fun spin(iters: Int) {
        var x = sink
        for (i in 0 until iters) x = x * 1.0000001 + 0.5
        sink = x
    }

    private fun calibrate(): Int {
        repeat(5) { spin(2_000_000) } // let the JIT warm up
        val t0 = System.nanoTime()
        spin(5_000_000)
        val nsPerIter = (System.nanoTime() - t0).toDouble() / 5_000_000
        return (10_000_000 / nsPerIter).toInt().coerceIn(10_000, 100_000_000)
    }

    private fun kindOf(name: String): String = when {
        name.startsWith("lab-cpu-") -> "cpu"
        name.startsWith("lab-io-") -> "io"
        name.startsWith("lab-lock-") -> "lock"
        name.startsWith("lab-pool-") -> "pool"
        name.startsWith("lab-deadlock-") -> "deadlock"
        name.startsWith("lab-race-") -> "race"
        name.startsWith("lab-volatile-") || name.startsWith("lab-plain-") -> "volatile"
        else -> "jvm"
    }

    @Synchronized private fun sample() {
        val now = System.nanoTime()
        val dt = (now - lastTs).coerceAtLeast(1)
        val dead = tb.findDeadlockedThreads()?.toSet() ?: emptySet()
        val cpuNow = HashMap<Long, Long>()
        val rows = tb.dumpAllThreads(false, false).filterNotNull().map { ti ->
            val id = ti.threadId
            val ns = tb.getThreadCpuTime(id)
            if (ns >= 0) cpuNow[id] = ns
            val prev = lastCpu[id]
            val cpu = if (ns >= 0 && prev != null) ((ns - prev) * 100.0 / dt).coerceIn(0.0, 100.0) else 0.0
            ThreadRow(
                id = id, name = ti.threadName, kind = kindOf(ti.threadName), state = ti.threadState.name,
                cpu = Math.round(cpu * 10) / 10.0,
                lock = ti.lockName?.let(::shortLock), lockOwner = ti.lockOwnerName,
                deadlocked = id in dead, daemon = ti.isDaemon,
            )
        }.sortedWith(compareBy({ it.kind == "jvm" }, { it.name.length }, { it.name }))
        val rates = work.mapValues { (k, a) ->
            val cur = a.sum()
            val r = (cur - (lastWork[k] ?: cur)) * 1e9 / dt
            lastWork[k] = cur
            Math.round(r * 10) / 10.0
        }
        lastCpu = cpuNow
        lastTs = now
        val p = pool
        val snap = ThreadSnap(
            ts = System.currentTimeMillis(), cores = cores,
            processCpu = pct(os.processCpuLoad), systemCpu = pct(os.cpuLoad), loadAvg = os.systemLoadAverage,
            threads = rows, work = rates, config = config.toMap(),
            pool = p?.let { PoolInfo(it.poolSize, it.activeCount, it.queue.size, it.completedTaskCount) },
            peakThreads = tb.peakThreadCount,
        )
        latest = snap
        synchronized(history) {
            history.addLast(snap)
            while (history.size > 240) history.removeFirst()
        }
    }

    private fun pct(x: Double) = if (x < 0) 0.0 else Math.round(x * 1000) / 10.0

    /** "java.lang.Object@1b2c3d" → "Object@1b2c3d" */
    private fun shortLock(s: String) = s.substringAfterLast('.').replace("ReentrantLock\$NonfairSync", "ReentrantLock")
}
