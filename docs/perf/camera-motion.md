# Camera speed, before and after

Real GPU: ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL ES 3.2). Measured per animation frame (`npm run camera:measure`).
"Peak change" is the largest difference between the speeds of two consecutive frames: what reads as a jolt.

| Viewport | Scenario | Measure | Before | After | Change |
| --- | --- | --- | --- | --- | --- |
| desktop | Slow scroll (300 px/s) | Linear speed, max (units/frame) | 0.0339 | 0.0073 | -79 % |
| desktop | Slow scroll (300 px/s) | Linear speed, p95 (units/frame) | 0.0106 | 0.0061 | -42 % |
| desktop | Slow scroll (300 px/s) | Linear peak change (units/frame²) | 0.0060 | 0.0002 | -97 % |
| desktop | Slow scroll (300 px/s) | Angular speed, max (°/frame) | 1.046 | 0.250 | -76 % |
| desktop | Slow scroll (300 px/s) | Angular speed, p95 (°/frame) | 0.439 | 0.234 | -47 % |
| desktop | Slow scroll (300 px/s) | Angular peak change (°/frame²) | 0.168 | 0.007 | -96 % |
| desktop | Fast scroll (whole page in 0.6 s) | Linear speed, max (units/frame) | 0.3524 | 0.0145 | -96 % |
| desktop | Fast scroll (whole page in 0.6 s) | Linear speed, p95 (units/frame) | 0.0080 | 0.0139 | 73 % |
| desktop | Fast scroll (whole page in 0.6 s) | Linear peak change (units/frame²) | 0.2573 | 0.0018 | -99 % |
| desktop | Fast scroll (whole page in 0.6 s) | Angular speed, max (°/frame) | 13.373 | 0.873 | -93 % |
| desktop | Fast scroll (whole page in 0.6 s) | Angular speed, p95 (°/frame) | 0.278 | 0.794 | 186 % |
| desktop | Fast scroll (whole page in 0.6 s) | Angular peak change (°/frame²) | 12.169 | 0.052 | -100 % |
| desktop | Nav jump Home → Contact | Linear speed, max (units/frame) | 0.3499 | 0.0142 | -96 % |
| desktop | Nav jump Home → Contact | Linear speed, p95 (units/frame) | 0.0228 | 0.0137 | -40 % |
| desktop | Nav jump Home → Contact | Linear peak change (units/frame²) | 0.2906 | 0.0018 | -99 % |
| desktop | Nav jump Home → Contact | Angular speed, max (°/frame) | 13.543 | 0.826 | -94 % |
| desktop | Nav jump Home → Contact | Angular speed, p95 (°/frame) | 0.489 | 0.783 | 60 % |
| desktop | Nav jump Home → Contact | Angular peak change (°/frame²) | 13.054 | 0.047 | -100 % |
| mobile | Slow scroll (300 px/s) | Linear speed, max (units/frame) | 0.0234 | 0.0104 | -56 % |
| mobile | Slow scroll (300 px/s) | Linear speed, p95 (units/frame) | 0.0113 | 0.0075 | -34 % |
| mobile | Slow scroll (300 px/s) | Linear peak change (units/frame²) | 0.0015 | 0.0004 | -72 % |
| mobile | Slow scroll (300 px/s) | Angular speed, max (°/frame) | 1.122 | 0.307 | -73 % |
| mobile | Slow scroll (300 px/s) | Angular speed, p95 (°/frame) | 0.426 | 0.278 | -35 % |
| mobile | Slow scroll (300 px/s) | Angular peak change (°/frame²) | 0.089 | 0.012 | -87 % |
| mobile | Fast scroll (whole page in 0.6 s) | Linear speed, max (units/frame) | 0.1191 | 0.0135 | -89 % |
| mobile | Fast scroll (whole page in 0.6 s) | Linear speed, p95 (units/frame) | 0.0398 | 0.0123 | -69 % |
| mobile | Fast scroll (whole page in 0.6 s) | Linear peak change (units/frame²) | 0.0681 | 0.0015 | -98 % |
| mobile | Fast scroll (whole page in 0.6 s) | Angular speed, max (°/frame) | 10.193 | 0.876 | -91 % |
| mobile | Fast scroll (whole page in 0.6 s) | Angular speed, p95 (°/frame) | 0.641 | 0.779 | 22 % |
| mobile | Fast scroll (whole page in 0.6 s) | Angular peak change (°/frame²) | 5.792 | 0.074 | -99 % |
| mobile | Nav jump Home → Contact | Linear speed, max (units/frame) | 0.1654 | 0.0134 | -92 % |
| mobile | Nav jump Home → Contact | Linear speed, p95 (units/frame) | 0.0354 | 0.0122 | -66 % |
| mobile | Nav jump Home → Contact | Linear peak change (units/frame²) | 0.1600 | 0.0016 | -99 % |
| mobile | Nav jump Home → Contact | Angular speed, max (°/frame) | 10.343 | 0.833 | -92 % |
| mobile | Nav jump Home → Contact | Angular speed, p95 (°/frame) | 1.144 | 0.771 | -33 % |
| mobile | Nav jump Home → Contact | Angular peak change (°/frame²) | 7.336 | 0.073 | -99 % |

![Speed over time](camera-motion.png)
