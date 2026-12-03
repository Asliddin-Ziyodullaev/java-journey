package uz.az.javalab

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ConcurrencyLabTest {
    @Test fun `synchronized counters are exact`() {
        val r = ConcurrencyLab.race(4, 200_000).associateBy { it.variant }
        for (v in listOf("synchronized", "atomic", "adder")) assertEquals(800_000L, r.getValue(v).actual, v)
        // count++ and volatile count++: the result isn't guaranteed, it just must not exceed the expected total.
        assertTrue(r.getValue("plain").actual <= 800_000L)
    }

    @Test fun `volatile reader sees the change`() {
        val v = ConcurrencyLab.visibility(true, 200, 2000)
        assertTrue(v.saw)
    }
}
