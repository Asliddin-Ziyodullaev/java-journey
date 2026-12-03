# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [1.0.0] - 2026-12-03

### Added
- **JVM map**: heap (Eden, Survivor, Old, String pool), Metaspace, code cache and thread stacks with live MXBean numbers, explanations, typical errors, flags and 14 FAQ items.
- **Stack and heap**: three programs stepped line by line (references, pass-by-value, recursion), with garbage objects marked.
- **String pool**: 11 experiments run on the real JVM (literals, `new`, `intern()`, compile-time constants, `final`, compact strings, the `Integer` cache) with guess-then-reveal and a memory diagram.
- **GC simulator**: Minor GC (mark → copy → clear), Full GC (mark → sweep → compact), promotion and promotion failure.
- **Live JVM**: memory pools, a two-minute chart, a GC event table and load generators (garbage stream, retained memory, humongous arrays, `System.gc()`).
- **Threads and CPU**: per-core load, CPU capacity, a per-thread timeline; CPU-bound, IO, single-lock, thread pool and deadlock scenarios; a race-condition contest and a `volatile` visibility experiment.
- Uzbek and English UI, light and dark theme.
