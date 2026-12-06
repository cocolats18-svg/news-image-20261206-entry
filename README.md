# The world in one day — 6 December 2026

[![make.fun · news-image-20261206](https://make.fun/badge/news-image-20261206.svg)](https://make.fun/bounty/news-image-20261206?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206)
[![rank](https://make.fun/badge/news-image-20261206/cocolats18-svg/news-image-20261206-entry/rank.svg)](https://make.fun/bounty/news-image-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206)
[![reward](https://make.fun/badge/news-image-20261206/cocolats18-svg/news-image-20261206-entry/reward.svg)](https://make.fun/bounty/news-image-20261206?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261206)

A 1024×1024 newspaper front page summing up Sunday 6 December 2026: the lead story is the execution of Fort Hood shooter Nidal Hasan by firing squad — the first US military execution since 1961 — above a grid of the day's other big stories, from the Fujian tunnel fire that killed 26 and the deadly attack on Pakistan's Reko Diq mine camp to an F-16 crash near the Strait of Hormuz, the war in Ukraine, a migrant boat sinking off Tunisia and China's reported satellite-based missile interception test, with a closing strip of briefs on Mike Waltz, John Bolton, the Houthi threat to Riyadh and the Doha Forum.

## Run it

Requires Node 22 (standard library only, no dependencies, no network).

```sh
MAKEFUN_OUTPUT_DIR=./out node main.ts
```

This writes `entry.png` (1024×1024) into the output directory. The program is fully deterministic: every run produces byte-identical output. The PNG is encoded by hand with the standard library (`node:zlib` deflate); the lettering is a built-in 5×7 bitmap font and every pictogram is drawn from vector primitives — no assets, no network, no clock.
