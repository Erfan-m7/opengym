# Notices

## Peak System and openGym

Peak System is a modified version of **openGym**.

openGym — Copyright (C) 2026 Duarte Santos — <https://github.com/DuarteSantos8/openGym>.
openGym is licensed under the **GNU AGPL v3.0** (see [LICENSE](LICENSE)).

The changes made in this fork are copyright their respective authors (see the git history) and
are licensed under the same GNU AGPL v3.0. If you run a modified version of Peak System as a
network service, the AGPL requires you to offer its users the corresponding source.

### What this fork changes

Peak System turns openGym, a gym and body-weight tracker, into a personal life-system app in
which the gym tracker is one section.

- Kept from openGym: the React frontend shell and design system, the exercise library and its
  detail view, the guided workout, the training-history importers, plan sharing (widened to the
  whole system), the Node API with passkey accounts, sessions and per-user JSON storage, and the
  Docker Compose deployment.
- Added: the Peak System engine and views (Today, Week, System, Know), a Gym program with double
  progression and goal-based exercise recommendations, and a server-side relay to the Anthropic
  API for the optional AI features.
- Removed: openGym's routines, weekly plan, progression policies, statistics and body-weight
  views, admin dashboard, push notifications, translations, mobile app projects, demo build and
  marketing site, and the "AI Coach" an earlier stage of this fork had added.

[CHANGELOG.md](CHANGELOG.md) has the full list.

### Upstream's app-store permission

Upstream openGym's notice grants an additional permission under section 7 of the AGPL v3.0 for
distributing the openGym mobile application through app stores whose terms would otherwise be
incompatible with the AGPL. This fork contains no mobile application and grants no additional
permission of its own for the changes made here. For the exact wording of upstream's permission,
see the `NOTICE.md` in the openGym repository.

## Runtime dependencies

The API depends on [`@simplewebauthn/server`](https://github.com/MasterKale/SimpleWebAuthn) and
on [`@anthropic-ai/sdk`](https://github.com/anthropics/anthropic-sdk-typescript); the frontend on
React, React Router and Zustand. They are installed from npm at build time, are not included in
this repository, and are distributed under their own licences.

Using the optional AI features requires an Anthropic API key and is subject to Anthropic's terms.
That is a matter between the instance owner and Anthropic; Peak System ships no credentials.

## Body diagram geometry

The muscle outlines the body maps are drawn from (`frontend/src/lib/body-paths.js`) are derived
from [**MuscleMap**](https://github.com/melihcolpan/MuscleMap) by Melih Colpan, used under the
**MIT License** and reproduced below. MuscleMap ships its path data as Swift source rather than
`.svg` files; the paths were converted to a JSON module, its sub-group shapes were dropped, and
nothing else about the artwork was changed.

```
MIT License

Copyright (c) 2026 Melih Colpan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Exercise data and media

The exercise names and instructions (`frontend/src/lib/exercises-data.js`), and the images and
animations (fetched into `media/` on first run, or loaded from a CDN in development), come from
[**hasaneyldrm/exercises-dataset**](https://github.com/hasaneyldrm/exercises-dataset)
and are **not** covered by the AGPL licence of this project: they remain under that dataset's own
terms. The media files are not distributed in this repository. If you redistribute Peak System
with the media included, review the dataset's licence first.
