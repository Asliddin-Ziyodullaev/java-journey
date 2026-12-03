# Security policy

## Supported versions

Security fixes are provided for the latest version on the `main` branch.

## Reporting a vulnerability

Please do not disclose a suspected vulnerability in a public issue. Use [GitHub's private vulnerability reporting form](https://github.com/Asliddin-Ziyodullaev/java-journey/security/advisories/new). If that form is unavailable, contact the maintainers privately through the [project's GitHub page](https://github.com/Asliddin-Ziyodullaev/java-journey).

Include the affected commit or version, a minimal reproduction, the likely impact, and any suggested fix. You should receive an acknowledgement within seven days.

## Security model

Keep these in mind when reporting or contributing:

- java-lab is a **local learning tool**. The server listens on `127.0.0.1` and has **no authentication**.
- Its API is designed to stress the JVM: it burns CPU, allocates memory, starts threads and creates a deadlock on request. Anyone who can reach the port can do the same, so never expose it on a network or put it behind a public reverse proxy.
- `./gradlew run` starts the JVM with `--add-opens java.base/java.lang=ALL-UNNAMED` so the String section can read String internals, and the `volatile` experiment uses the deprecated `Thread.stop()`. Both are for teaching only; don't copy them into production code.
