# Text contrast over the real scene

Real GPU: ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL ES 3.2) (`npm run contrast:measure`). WCAG ratio between each text's color and the worst
pixel behind its glyphs, with the section at rest. "Scene alone" leaves the soft text shadow out.
Minimum asked for: 4.5:1.

| Viewport | Language | Section | Texts | Worst ratio | Worst text | Scene alone |
| --- | --- | --- | --- | --- | --- | --- |
| 1440×900 | es | home | 6 | 6.71 | INGENIERO EN SISTEMAS · DESARROLLADOR FULL STACK | 6.42 |
| 1440×900 | es | projects (Voryn) | 16 | 4.99 | EN DESARROLLO | 4.49 |
| 1440×900 | es | projects (SofiGior) | 18 | 4.97 | ES / EN / PT | 4.49 |
| 1440×900 | es | experience | 12 | 4.87 | Feb 2025 — Nov 2026 | 4.51 |
| 1440×900 | es | about | 2 | 9.58 | Soy Juan, Ingeniero en Sistemas de Rosario, Arge | 8.47 |
| 1440×900 | es | contact | 10 | 6.91 | © 2026 Juan Aressi · | 5.86 |
| 1440×900 | en | home | 6 | 6.72 | SYSTEMS ENGINEER · FULL STACK DEVELOPER | 6.42 |
| 1440×900 | en | projects (Voryn) | 16 | 4.99 | IN DEVELOPMENT | 4.49 |
| 1440×900 | en | projects (SofiGior) | 18 | 4.97 | ES / EN / PT | 4.49 |
| 1440×900 | en | experience | 12 | 4.87 | Feb 2025 — Nov 2026 | 4.51 |
| 1440×900 | en | about | 2 | 9.41 | I'm Juan, a Systems Engineer from Rosario, Argen | 8.47 |
| 1440×900 | en | contact | 10 | 6.82 | © 2026 Juan Aressi · | 5.86 |
| 390×844 | es | home | 6 | 7.69 | INGENIERO EN SISTEMAS · DESARROLLADOR FULL STACK | 7.69 |
| 390×844 | es | projects (Voryn) | 5 | 7.69 | 2026 · En desarrollo | 7.69 |
| 390×844 | es | experience | 10 | 7.69 | Feb 2025 — Nov 2026 | 7.69 |
| 390×844 | es | about | 2 | 13.29 | Soy Juan, Ingeniero en Sistemas de Rosario, Arge | 13.29 |
| 390×844 | es | contact | 10 | 7.69 | © 2026 Juan Aressi · | 7.69 |
| 390×844 | en | home | 6 | 7.69 | SYSTEMS ENGINEER · FULL STACK DEVELOPER | 7.69 |
| 390×844 | en | projects (Voryn) | 5 | 7.69 | 2026 · In development | 7.69 |
| 390×844 | en | experience | 10 | 7.69 | Feb 2025 — Nov 2026 | 7.69 |
| 390×844 | en | about | 2 | 13.29 | I'm Juan, a Systems Engineer from Rosario, Argen | 13.29 |
| 390×844 | en | contact | 10 | 7.69 | © 2026 Juan Aressi · | 7.69 |
