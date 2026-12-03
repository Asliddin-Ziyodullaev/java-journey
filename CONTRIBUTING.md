# Contributing

Thanks for your interest in java-lab! Bug reports, new experiments, corrections and translations are welcome.

## Before you start

- For a bug, open an issue with the **Bug report** form first, unless the fix is tiny.
- For a new section or experiment, open a **Feature request** so we can agree on the scope before you write code.
- If an explanation in the lab is wrong or misleading, please report it: correctness matters more than anything else in a learning tool. Link to the JLS, JVM spec, JEP or OpenJDK source if you can.

## Development setup

Requires JDK 17 or newer.

```bash
git clone https://github.com/Asliddin-Ziyodullaev/java-journey.git && cd java-journey
./gradlew run        # http://127.0.0.1:7001
./gradlew test
```

The UI files are served from the classpath, so restart `./gradlew run` after changing them.

## Project layout

```
src/main/kotlin/uz/az/javalab/Main.kt           Ktor server: static files, REST API, /ws
src/main/kotlin/uz/az/javalab/JvmMonitor.kt     memory pools, GC notifications, load generators
src/main/kotlin/uz/az/javalab/ThreadLab.kt      thread scenarios and thread/CPU sampling
src/main/kotlin/uz/az/javalab/Strings.kt        String experiment results → diagram data
src/main/java/uz/az/javalab/StringLab.java      String experiments (Java, for javac's constant rules)
src/main/java/uz/az/javalab/ConcurrencyLab.java race-condition and volatile experiments
src/main/resources/web/                         the UI: one HTML page, plain JS and CSS, no build step
```

## Guidelines

- **No UI build step and no new runtime dependencies** unless there is a strong reason. Discuss it in an issue first.
- **Real over simulated:** if something can be measured on the running JVM, measure it, and say clearly in the UI when a section is a teaching model instead.
- **Experiments that depend on javac or the JMM** (constant folding, `volatile`, `synchronized`) belong in the Java files, not Kotlin, because Kotlin compiles them differently.
- **Translations:** every user-facing string exists in Uzbek and English: `L('uz', 'en')` in JS, `data-en` in `index.html`, `Text(uz, en)` in `StringLab.java`.
- **Keep it safe to run:** load generators must stay bounded (memory capped below the max heap, thread counts capped) so the lab can't crash the JVM or freeze the machine.
- **Security:** the server listens on `127.0.0.1` and has no authentication. Don't add anything that exposes it to the network by default.
- **Style:** match the surrounding code: 4 spaces in Kotlin/Java, 2 spaces in JS/CSS/HTML, single quotes in JS, small functions. Code comments are in English and explain *why*.

## Checks

Run before opening a PR:

```bash
./gradlew test       # unit tests
./gradlew run        # open the UI and click through the sections you touched, in both languages
```

CI runs the tests on JDK 17 and a smoke test of the API with the app running on Java 17 and 21.

## Pull requests

- Keep a PR focused on one change, and describe what and why.
- Add screenshots for UI changes (light and dark theme if colors changed).
- Update `README.md`, `README.uz.md` and `CHANGELOG.md` when behavior changes.

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
