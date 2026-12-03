plugins {
    kotlin("jvm") version "2.1.21"
    kotlin("plugin.serialization") version "2.1.21"
    application
}

group = "uz.az"
version = "0.1.0"

repositories { mavenCentral() }

val ktor = "3.1.3"

dependencies {
    implementation("io.ktor:ktor-server-core:$ktor")
    implementation("io.ktor:ktor-server-cio:$ktor")
    implementation("io.ktor:ktor-server-content-negotiation:$ktor")
    implementation("io.ktor:ktor-server-websockets:$ktor")
    implementation("io.ktor:ktor-serialization-kotlinx-json:$ktor")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.8.1")
    implementation("ch.qos.logback:logback-classic:1.5.18")

    testImplementation(kotlin("test"))
}

kotlin { jvmToolchain(17) }

application {
    mainClass.set("uz.az.javalab.MainKt")
    applicationName = "java-lab"
    applicationDefaultJvmArgs = listOf(
        // Small heap: GC runs often and is easy to watch on the chart.
        "-Xms64m", "-Xmx256m", "-XX:+UseG1GC",
        // Lets the String section read a String's internal byte[] and coder fields (teaching only).
        "--add-opens", "java.base/java.lang=ALL-UNNAMED",
    )
}

tasks.test {
    useJUnitPlatform()
    jvmArgs("--add-opens", "java.base/java.lang=ALL-UNNAMED")
}
