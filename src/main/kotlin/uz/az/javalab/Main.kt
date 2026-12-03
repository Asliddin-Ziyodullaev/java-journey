package uz.az.javalab

import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.Application
import io.ktor.server.application.install
import io.ktor.server.cio.CIO
import io.ktor.server.engine.embeddedServer
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.response.respond
import io.ktor.server.response.respondText
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.route
import io.ktor.server.routing.routing
import io.ktor.server.websocket.WebSockets
import io.ktor.server.websocket.webSocket
import io.ktor.websocket.Frame
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory

val SjJson = Json {
    encodeDefaults = true
    ignoreUnknownKeys = true
    classDiscriminator = "type"
}

private val Port: Int = System.getenv("JAVA_LAB_PORT")?.toIntOrNull() ?: 7001
private val StaticFile = Regex("^[a-z]+\\.(js|css)$")

fun main() {
    val log = LoggerFactory.getLogger("JavaLab")
    val monitor = JvmMonitor(CoroutineScope(SupervisorJob() + Dispatchers.Default)).also { it.start() }
    val threads = ThreadLab().also { it.start() }
    log.info("JVM memory lab: http://127.0.0.1:$Port  (heap max {} MB, GC: {})",
        monitor.info.heapMax / (1024 * 1024), monitor.info.gcNames.joinToString())
    embeddedServer(CIO, host = "127.0.0.1", port = Port) { javaLabModule(monitor, threads) }.start(wait = true)
}

fun Application.javaLabModule(monitor: JvmMonitor, lab: ThreadLab) {
    install(ContentNegotiation) { json(SjJson) }
    install(WebSockets)

    routing {
        get("/") { call.respondText(resource("web/index.html")!!, ContentType.Text.Html) }
        get("/{file}") {
            val f = call.parameters["file"]!!
            val body = if (StaticFile.matches(f)) resource("web/$f") else null
            if (body == null) { call.respond(HttpStatusCode.NotFound, "not found"); return@get }
            call.respondText(body, if (f.endsWith(".js")) ContentType.Text.JavaScript else ContentType.Text.CSS)
        }

        route("/api") {
            get("/jvm") { call.respond(monitor.info) }
            get("/strings") { call.respond(runStringExperiments(call.request.queryParameters["lang"] ?: "uz")) }
            get("/live") { call.respond(monitor.snapshot()) }
            post("/live/churn") { monitor.setChurn(call.q("mb")); call.respond(monitor.snapshot()) }
            post("/live/retain") { monitor.retain(call.q("mb")); call.respond(monitor.snapshot()) }
            post("/live/humongous") { monitor.humongous(call.q("mb")); call.respond(monitor.snapshot()) }
            post("/live/release") { monitor.release(); call.respond(monitor.snapshot()) }
            post("/live/garbage") { monitor.garbage(call.q("mb")); call.respond(monitor.snapshot()) }
            post("/live/gc") { monitor.gc(); call.respond(monitor.snapshot()) }

            route("/threads") {
                get { lab.latest?.let { call.respond(it) } ?: call.respond(HttpStatusCode.NoContent) }
                get("/history") { call.respond(lab.history()) }
                post("/set") { lab.setThreads(call.request.queryParameters["kind"] ?: "", call.q("n")); call.respond(mapOf("ok" to true)) }
                post("/pool") { lab.setPool(call.q("size")); call.respond(mapOf("ok" to true)) }
                post("/pool/submit") { lab.submit(call.q("n")); call.respond(mapOf("ok" to true)) }
                post("/pool/clear") { lab.clearQueue(); call.respond(mapOf("ok" to true)) }
                post("/deadlock") { lab.startDeadlock(); call.respond(mapOf("ok" to true)) }
                post("/deadlock/resolve") { lab.resolveDeadlock(); call.respond(mapOf("ok" to true)) }
                post("/stop") { lab.stopAll(); call.respond(mapOf("ok" to true)) }
                post("/race") {
                    val r = withContext(Dispatchers.IO) { lab.race(call.q("threads"), call.q("n")) }
                    if (r == null) call.respond(HttpStatusCode.Conflict, mapOf("error" to "busy")) else call.respond(r)
                }
                post("/volatile") {
                    val r = withContext(Dispatchers.IO) { lab.visibility() }
                    if (r == null) call.respond(HttpStatusCode.Conflict, mapOf("error" to "busy")) else call.respond(r)
                }
            }
        }

        webSocket("/ws") {
            val pump = launch {
                monitor.events.collect { send(Frame.Text(SjJson.encodeToString(LiveEvent.serializer(), it))) }
            }
            try { for (frame in incoming) { /* listen only */ } } finally { pump.cancel() }
        }
    }
}

private fun io.ktor.server.application.ApplicationCall.q(name: String): Int =
    request.queryParameters[name]?.toIntOrNull() ?: 0

private fun resource(path: String): String? =
    JvmMonitor::class.java.classLoader.getResource(path)?.readText()
