package uz.az.javalab;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.LongAdder;

/**
 * Two classic multithreading problems, on the real JVM:
 *  1) race condition: count++ is not atomic (read → +1 → write), so parallel threads lose each other's writes;
 *  2) visibility: the JIT may keep a non-volatile field in a register and hoist the read out of the loop,
 *     so the reading thread never sees the value another thread wrote.
 *
 * Written in Java because it demonstrates the rules of the Java memory model (JMM) itself.
 */
public final class ConcurrencyLab {
    private ConcurrencyLab() {}

    // ------------------------------------------------------------------ race condition

    static final class Counter {
        int plain;
        volatile int vol;
        int synced;
        final AtomicInteger atomic = new AtomicInteger();
        final LongAdder adder = new LongAdder();
    }

    public static final class RaceResult {
        public final String variant, code;
        public final long expected, actual, ms;
        RaceResult(String variant, String code, long expected, long actual, long ms) {
            this.variant = variant; this.code = code; this.expected = expected; this.actual = actual; this.ms = ms;
        }
    }

    private interface Body { void run(Counter c, int n); }

    public static List<RaceResult> race(int threads, int n) throws InterruptedException {
        List<RaceResult> out = new ArrayList<>();
        out.add(run("plain", "count++", threads, n, (c, k) -> { for (int i = 0; i < k; i++) c.plain++; }, c -> c.plain));
        out.add(run("volatile", "volatile count++", threads, n, (c, k) -> { for (int i = 0; i < k; i++) c.vol++; }, c -> c.vol));
        out.add(run("synchronized", "synchronized (lock) { count++; }", threads, n, (c, k) -> {
            for (int i = 0; i < k; i++) synchronized (c) { c.synced++; }
        }, c -> c.synced));
        out.add(run("atomic", "atomic.incrementAndGet()", threads, n, (c, k) -> { for (int i = 0; i < k; i++) c.atomic.incrementAndGet(); }, c -> c.atomic.get()));
        out.add(run("adder", "adder.increment()", threads, n, (c, k) -> { for (int i = 0; i < k; i++) c.adder.increment(); }, c -> c.adder.sum()));
        return out;
    }

    private interface Read { long get(Counter c); }

    private static RaceResult run(String name, String code, int threads, int n, Body body, Read read) throws InterruptedException {
        Counter c = new Counter();
        CountDownLatch start = new CountDownLatch(1);
        List<Thread> ts = new ArrayList<>();
        for (int t = 0; t < threads; t++) {
            Thread th = new Thread(() -> {
                try { start.await(); } catch (InterruptedException e) { return; }
                body.run(c, n);
            }, "lab-race-" + name + "-" + (t + 1));
            th.setDaemon(true);
            ts.add(th);
            th.start();
        }
        long t0 = System.nanoTime();
        start.countDown(); // all threads start at the same moment
        for (Thread th : ts) th.join();
        long ms = (System.nanoTime() - t0) / 1_000_000;
        return new RaceResult(name, code, (long) threads * n, read.get(c), ms);
    }

    // ------------------------------------------------------------------ visibility (volatile)

    static final class Flag {
        boolean plain;
        volatile boolean vol;
    }

    public static final class VisResult {
        public final String variant;
        public final boolean saw;
        public final long reactMicros, iterations;
        public final boolean stopped;
        VisResult(String variant, boolean saw, long reactMicros, long iterations, boolean stopped) {
            this.variant = variant; this.saw = saw; this.reactMicros = reactMicros; this.iterations = iterations; this.stopped = stopped;
        }
    }

    /** When the JIT compiles this loop it hoists the read of f.plain out of it (loop-invariant hoisting). */
    static long spinPlain(Flag f) {
        long n = 0;
        while (!f.plain) n++;
        return n;
    }

    /** A volatile read is repeated from memory on every iteration and cannot be hoisted. */
    static long spinVolatile(Flag f) {
        long n = 0;
        while (!f.vol) n++;
        return n;
    }

    /**
     * The reader thread spins waiting for the flag; after warmupMs (enough for the JIT to compile the loop)
     * the main thread sets the flag to true and waits up to waitMs.
     */
    public static VisResult visibility(boolean useVolatile, long warmupMs, long waitMs) throws InterruptedException {
        Flag f = new Flag();
        long[] iters = {-1};
        long[] seenAt = {0};
        Thread reader = new Thread(() -> {
            iters[0] = useVolatile ? spinVolatile(f) : spinPlain(f);
            seenAt[0] = System.nanoTime();
        }, useVolatile ? "lab-volatile-reader" : "lab-plain-reader");
        reader.setDaemon(true);
        reader.start();
        Thread.sleep(warmupMs);
        long setAt = System.nanoTime();
        if (useVolatile) f.vol = true; else f.plain = true;
        reader.join(waitMs);
        boolean saw = !reader.isAlive();
        boolean stopped = false;
        if (!saw) stopped = stopHard(reader);
        return new VisResult(useVolatile ? "volatile" : "plain", saw, saw ? (seenAt[0] - setAt) / 1000 : -1, iters[0], stopped);
    }

    /**
     * Stops a stuck thread. The loop never checks for interrupts, so only the deprecated Thread.stop()
     * helps (works on Java 17, throws on 20+). For teaching only!
     */
    @SuppressWarnings({"deprecation", "removal"})
    private static boolean stopHard(Thread t) {
        try {
            t.stop();
            t.join(1000);
            return !t.isAlive();
        } catch (UnsupportedOperationException | InterruptedException e) {
            return false;
        }
    }
}
