package uz.az.javalab

import com.sun.management.GarbageCollectionNotificationInfo
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.lang.management.ManagementFactory
import java.lang.management.MemoryType
import javax.management.NotificationEmitter
import javax.management.openmbean.CompositeData

@Serializable
data class PoolStat(val name: String, val kind: String, val heap: Boolean, val used: Long, val committed: Long, val max: Long)

@Serializable
data class GcStat(val name: String, val count: Long, val timeMs: Long)

@Serializable
data class JvmInfo(
    val javaVersion: String,
    val vmName: String,
    val vendor: String,
    val gcNames: List<String>,
    val heapMax: Long,
    val cpus: Int,
    val inputArgs: List<String>,
    val pid: Long,
)

@Serializable
sealed interface LiveEvent {
    @Serializable @SerialName("live")
    data class Snapshot(
        val ts: Long,
        val pools: List<PoolStat>,
        val heapUsed: Long,
        val heapCommitted: Long,
        val heapMax: Long,
        val nonHeapUsed: Long,
        val gcs: List<GcStat>,
        val threads: Int,
        val loadedClasses: Int,
        val retainedMb: Int,
        val churnMbPerSec: Int,
        val allocatedMb: Long,
    ) : LiveEvent

    @Serializable @SerialName("gc")
    data class Gc(
        val ts: Long,
        val name: String,
        val action: String,
        val cause: String,
        val durationMs: Long,
        /** Used bytes per pool kind (eden/survivor/old), before and after the GC. */
        val before: Map<String, Long>,
        val after: Map<String, Long>,
    ) : LiveEvent
}

/** Derives a pool's role from its name (G1 Eden Space, PS Old Gen, Metaspace, ...). */
fun poolKind(name: String): String = when {
    "Eden" in name -> "eden"
    "Survivor" in name -> "survivor"
    "Old" in name || "Tenured" in name -> "old"
    "Metaspace" in name -> "metaspace"
    "Compressed Class" in name -> "classspace"
    "Code" in name -> "codecache"
    else -> "other"
}

/**
 * Watches the real JVM's memory and generates load for teaching:
 *  - churn: a stream of short-lived garbage (Eden fills up, young GCs run often),
 *  - retain: keeps objects reachable (like a memory leak; Old Gen grows).
 */
class JvmMonitor(private val scope: CoroutineScope) {
    private val _events = MutableSharedFlow<LiveEvent>(extraBufferCapacity = 256, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    val events: SharedFlow<LiveEvent> = _events

    private val mem = ManagementFactory.getMemoryMXBean()
    private val runtime = ManagementFactory.getRuntimeMXBean()
    private val threads = ManagementFactory.getThreadMXBean()
    private val classes = ManagementFactory.getClassLoadingMXBean()

    private val retained = ArrayList<ByteArray>()
    private var retainedBytes = 0L
    private val Chunk = 256 * 1024
    @Volatile private var sink: Array<ByteArray?> = arrayOfNulls(8) // churn objects live here briefly
    @Volatile var churnMbPerSec = 0
        private set
    @Volatile private var allocatedBytes = 0L

    val info = JvmInfo(
        javaVersion = System.getProperty("java.version"),
        vmName = System.getProperty("java.vm.name"),
        vendor = System.getProperty("java.vendor"),
        gcNames = ManagementFactory.getGarbageCollectorMXBeans().map { it.name },
        heapMax = mem.heapMemoryUsage.max,
        cpus = Runtime.getRuntime().availableProcessors(),
        inputArgs = runtime.inputArguments,
        pid = ProcessHandle.current().pid(),
    )

    fun start() {
        listenGc()
        scope.launch {
            while (isActive) { _events.tryEmit(snapshot()); delay(400) }
        }
        scope.launch {
            var i = 0
            val chunk = 64 * 1024
            while (isActive) {
                val perTick = churnMbPerSec * 1024L * 1024 / 20 // 50 ms tick
                var done = 0L
                while (done < perTick) {
                    sink[i++ and 7] = ByteArray(chunk) // the previous one becomes garbage at once
                    done += chunk
                }
                allocatedBytes += done
                delay(50)
            }
        }
    }

    fun setChurn(mbPerSec: Int) { churnMbPerSec = mbPerSec.coerceIn(0, 300) }

    /**
     * Retained memory (a memory-leak model). 256 KB chunks are below G1's humongous threshold
     * (half a region), so they take the normal path: Eden → Survivor → Old.
     * The total is capped at 60% of the max heap to avoid an OutOfMemoryError.
     */
    @Synchronized fun retain(mb: Int) {
        val cap = (info.heapMax * 0.6).toLong()
        repeat(mb.coerceIn(1, 200) * 4) {
            if (retainedBytes + Chunk > cap) return
            retained += ByteArray(Chunk); retainedBytes += Chunk; allocatedBytes += Chunk
        }
    }

    /** One large array: in G1 an object bigger than half a region skips Eden and goes straight to Old (humongous). */
    @Synchronized fun humongous(mb: Int) {
        val size = mb.coerceIn(1, 32) * 1024 * 1024
        if (retainedBytes + size > info.heapMax * 0.6) return
        retained += ByteArray(size); retainedBytes += size; allocatedBytes += size
    }

    @Synchronized fun release() { retained.clear(); retainedBytes = 0 }

    /** One-off garbage: allocated and dropped right away. */
    fun garbage(mb: Int) {
        val n = mb.coerceIn(1, 200) * 4
        repeat(n) { sink[it and 7] = ByteArray(Chunk) }
        allocatedBytes += n.toLong() * Chunk
    }

    fun gc() = System.gc()

    fun snapshot(): LiveEvent.Snapshot {
        val heap = mem.heapMemoryUsage
        return LiveEvent.Snapshot(
            ts = System.currentTimeMillis(),
            pools = ManagementFactory.getMemoryPoolMXBeans().filter { it.isValid }.map {
                val u = it.usage
                PoolStat(it.name, poolKind(it.name), it.type == MemoryType.HEAP, u.used, u.committed, u.max)
            },
            heapUsed = heap.used, heapCommitted = heap.committed, heapMax = heap.max,
            nonHeapUsed = mem.nonHeapMemoryUsage.used,
            gcs = ManagementFactory.getGarbageCollectorMXBeans().map { GcStat(it.name, it.collectionCount, it.collectionTime) },
            threads = threads.threadCount,
            loadedClasses = classes.loadedClassCount,
            retainedMb = synchronized(this) { (retainedBytes / (1024 * 1024)).toInt() },
            churnMbPerSec = churnMbPerSec,
            allocatedMb = allocatedBytes / (1024 * 1024),
        )
    }

    private fun listenGc() {
        for (gc in ManagementFactory.getGarbageCollectorMXBeans()) {
            (gc as? NotificationEmitter)?.addNotificationListener({ n, _ ->
                if (n.type != GarbageCollectionNotificationInfo.GARBAGE_COLLECTION_NOTIFICATION) return@addNotificationListener
                val gi = GarbageCollectionNotificationInfo.from(n.userData as CompositeData)
                fun byKind(m: Map<String, java.lang.management.MemoryUsage>) =
                    m.entries.groupBy { poolKind(it.key) }
                        .filterKeys { it in setOf("eden", "survivor", "old") }
                        .mapValues { (_, v) -> v.sumOf { it.value.used } }
                _events.tryEmit(
                    LiveEvent.Gc(
                        ts = System.currentTimeMillis(),
                        name = gi.gcName, action = gi.gcAction, cause = gi.gcCause,
                        durationMs = gi.gcInfo.duration,
                        before = byKind(gi.gcInfo.memoryUsageBeforeGc),
                        after = byKind(gi.gcInfo.memoryUsageAfterGc),
                    ),
                )
            }, null, null)
        }
    }
}
