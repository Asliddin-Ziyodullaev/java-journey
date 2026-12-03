package uz.az.javalab

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class StringLabTest {
    private val exps = runStringExperiments().associateBy { it.id }

    private fun region(expId: String, varName: String): String {
        val e = exps.getValue(expId)
        val id = e.vars.first { it.name == varName }.objectId
        return e.objects.first { it.id == id }.region
    }

    @Test fun `answers match Java rules`() {
        assertEquals("true", exps.getValue("literal").answer)
        assertEquals("false", exps.getValue("new").answer)
        assertEquals("true", exps.getValue("intern").answer)
        assertEquals("true", exps.getValue("const").answer)
        assertEquals("false", exps.getValue("runtime").answer)
        assertEquals("true", exps.getValue("final").answer)
        assertEquals("false", exps.getValue("builder").answer)
        assertEquals("true / false", exps.getValue("integer").answer)
        assertEquals("5 / 10", exps.getValue("compact").answer)
    }

    @Test fun `pool and heap are detected correctly`() {
        assertEquals("pool", region("new", "a"))
        assertEquals("heap", region("new", "c"))
        assertEquals("heap", region("runtime", "f"))
        assertEquals("cache", region("integer", "x1"))
        assertEquals("heap", region("integer", "y1"))
    }

    @Test fun `English texts are complete`() {
        val en = runStringExperiments("en")
        assertEquals(exps.size, en.size)
        assertEquals("What does a == b print?", en.first { it.id == "literal" }.question)
        assertTrue(en.all { it.title.isNotBlank() && it.explain.isNotBlank() })
        // The answers don't depend on the language.
        assertEquals(exps.values.map { it.answer }, en.map { it.answer })
    }

    @Test fun `new String shares the byte array`() {
        val e = exps.getValue("new")
        assertEquals(2, e.objects.size)
        assertTrue(e.objects.all { it.arrayId != null })
        assertEquals(e.objects[0].arrayId, e.objects[1].arrayId)
    }
}
