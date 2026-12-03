package uz.az.javalab

import kotlinx.serialization.Serializable

@Serializable
data class StrObject(
    /** System.identityHashCode: equal values mean it is the very same object. */
    val id: String,
    val type: String,
    val value: String,
    /** "pool": String pool, "cache": IntegerCache, "heap": an ordinary heap object. */
    val region: String,
    val bytes: Int? = null,
    val coder: String? = null,
    /** identityHashCode of the internal byte[]: equal when two Strings share one array. */
    val arrayId: String? = null,
)

@Serializable
data class StrVar(val name: String, val objectId: String)

@Serializable
data class StrExperiment(
    val id: String,
    val level: String,
    val title: String,
    val question: String,
    val code: String,
    val options: List<String>,
    val answer: String,
    val results: List<String>,
    val explain: String,
    val vars: List<StrVar>,
    val objects: List<StrObject>,
)

private fun hex(o: Any) = "@" + Integer.toHexString(System.identityHashCode(o))

/** Runs the Java experiments (texts in [lang]: "uz" or "en") and shapes the results for the memory diagram. */
fun runStringExperiments(lang: String = "uz"): List<StrExperiment> = StringLab.run().map { e ->
    val objects = LinkedHashMap<String, StrObject>()
    val vars = e.vars.map { v ->
        val ref = v.ref
        val id = hex(ref)
        objects.getOrPut(id) {
            when (ref) {
                is String -> {
                    val arr = StringLab.valueArray(ref)
                    StrObject(
                        id = id, type = "String", value = ref,
                        // Every value used in the experiments is already in the pool as a literal, so intern() adds nothing new.
                        region = if (ref === ref.intern()) "pool" else "heap",
                        bytes = arr?.size, coder = StringLab.coder(ref), arrayId = arr?.let(::hex),
                    )
                }
                is Int -> {
                    val original: Any = v.ref
                    val cached: Any = Integer.valueOf(ref)
                    StrObject(id, "Integer", ref.toString(), if (cached === original) "cache" else "heap")
                }
                else -> StrObject(id, ref.javaClass.simpleName, ref.toString(), "heap")
            }
        }
        StrVar(v.name, id)
    }
    StrExperiment(e.id, e.level, e.title.get(lang), e.question.get(lang), e.code.get(lang), e.options, e.answer, e.results, e.explain.get(lang), vars, objects.values.toList())
}
