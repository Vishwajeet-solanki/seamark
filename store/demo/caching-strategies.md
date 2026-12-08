---
title: Caching strategies
description: When to cache, what to cache, and how to keep it fresh.
tags: [caching, redis, performance]
date: 2026-11-30
---

A cache trades a little freshness for a lot of speed. The trick is choosing where it sits, and how it hears about changes.

```mermaid title="Cache-aside reads"
flowchart TD
  A[Client asks] --> B{In cache?}
  B -- yes --> C[Return it]
  B -- no --> D[(Database)]
  D --> E[Save to cache]
  E --> C
```

## Cache-aside

The app checks the cache first. On a miss it reads the database, saves the result, and returns it. Writes go to the database and **invalidate** the cached copy.

> [!TIP]
> Give every key a TTL. Even a long one stops stale data from living forever.

## Choosing a pattern

| Pattern | Reads | Writes | Best for |
| --- | --- | --- | --- |
| Cache-aside | Lazy | Invalidate | Read-heavy APIs |
| Write-through | Warm | In step | Consistency |
| Write-behind | Warm | Later | Heavy writes |
