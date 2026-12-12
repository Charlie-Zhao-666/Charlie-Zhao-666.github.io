# Sources, attribution and model limits

This offline simulator was implemented with Codex and Claude assistance and independent review. Its camera, controls and ship outline are original simplified presentation geometry. It does not use official game screenshots or assets. No claim is made that all algorithms are original or independently handwritten by the site author.

## Intended use / 用途

本代码仅用于本模拟器内的人机／AI 对战、教学演示与算法验证，不用于《战舰世界》真人对局。它不连接游戏客户端，不读取真人对局数据，也不向游戏发送控制指令，因此不会干预真人对局或破坏对局平衡。弹道、散布和舰体参数包含社区参考与明确的简化假设，不代表对游戏当前版本的完整复现。

This code is intended only for human–AI or AI–AI scenarios within this offline simulator, educational demonstrations, and algorithm validation. It is not used in World of Warships matches against human players. It does not connect to the game client, read live match data, or send control inputs to the game, so it does not interfere with live matches or competitive balance. Ballistics, dispersion, and ship parameters combine community references with explicit simplifying assumptions; this is not a complete reproduction of the current game.

## Pinned sources

- **jcw780/wows_shell**, commit `3221ac840196d3d6459d0816a697af9c19569afe`: community shell parameters, dispersion distribution and Euler reference comparison. MIT, Copyright (c) 2020 jcw780. Original license: [wows-shell-MIT.txt](licenses/wows-shell-MIT.txt). Source: https://github.com/jcw780/wows_shell/tree/3221ac840196d3d6459d0816a697af9c19569afe
- **landaire/wows-toolkit**, commit `e40199a4f73aa15095659a90762a086b7dea23ae`: ISA density, RK4/reference comparison, ballistic time scaling and explanatory notes. MIT, Copyright 2026 Lander Brandt. Original license: [wows-toolkit-MIT.txt](licenses/wows-toolkit-MIT.txt). Source: https://github.com/landaire/wows-toolkit/tree/e40199a4f73aa15095659a90762a086b7dea23ae
- **Tz-WIND/8111_for_wows**, commit `28470b6ff0c05bac8aa41bd7d986daa6814242e2`: offline observation-envelope research and local frozen fixtures only. No live bridge, login or game-control interface is provided by this website. MIT, Copyright (c) 2026 Tz-WIND/Lex_q. Original license: [8111-for-wows-MIT.txt](licenses/8111-for-wows-MIT.txt). Source: https://github.com/Tz-WIND/8111_for_wows/tree/28470b6ff0c05bac8aa41bd7d986daa6814242e2

The original license files above are copied unchanged from locally preserved, pinned sources. Link availability must be checked separately before publication. Upstream programs are not run by this lab.

## Reused browser runtime

This page reuses the personal site's existing xpython/xeus Python WebAssembly runtime and Comlink worker resources at `../nbody-lab/runtime/` and `../nbody-lab/runtime-support/`. It does not bundle another runtime, copy N-body scientific kernels, or run N-body capability benchmarks. The runtime distribution retains its existing license notices. Shared Python sources and their SHA-256 identities are listed in [source-manifest.json](data/source-manifest.json).

## Boundaries

The game build is unknown. The 460 mm AP parameter set and time factor 2.75 are community references; the time conversion is applied once. Fixed origin, 8-second reload, synthetic ship dimensions, geometric capsule hits and the adjustable pinhole camera are explicit simulator assumptions. Armour, penetration, damage, official camera calibration and live-match agreement are not simulated or established.

The absolute hit rate is hits divided by all fired rounds, including in-flight and invalid samples. The primary relative rate is the equal arithmetic mean of completed salvo ratios H_k/E_k; undefined baselines are excluded with counts, and ratios may exceed 100%. These differ from pooled H/E or hits/settled legacy statistics.

No project-owned public GitHub repository has been established in the project materials. The source download is this simulator's cleaned source package, not a link to an unrelated upstream repository. These notices preserve upstream rights and do not invent a new project-wide license.
