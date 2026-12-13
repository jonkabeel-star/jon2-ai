# Jon2 AI — iPhone-first free foundation

This folder is an isolated, static, installable PWA foundation. It does not modify the existing production app or Cloudflare Worker.

## Included
- Arabic RTL interface designed for iPhone Safari.
- Local-first project and conversation storage using IndexedDB with localStorage fallback.
- Explicit task planning for Research, Reasoning, Writing, Image, Voice, Video, Quality, and Memory workstreams.
- Export/import of project data as JSON.
- PWA manifest and service worker for static offline shell caching.

## Important limits
- The interface does not claim to be a trained language model. No model inference is bundled.
- The task planner is a deterministic workflow scaffold, not autonomous AI agents.
- Training, CUDA, persistent server-side execution, FFmpeg rendering, image generation, TTS, and YouTube publishing require compute/services and separate integrations. No paid API is configured.
- Browser storage is local to this device/browser and is not a cloud backup.

## Preview
If the repository's Pages deployment serves the repository root, open `/jon2-iphone/` on the deployed domain. Otherwise deploy this folder as a separate static Pages project without changing the current production project.


## Video Studio (local storyboard)
- Creates an editable six-scene production outline with duration, audience, dialect, style, and aspect ratio settings.
- Stores drafts in local browser storage and exports a UTF-8 text production brief.
- Scene text uses deterministic local templates. It does not generate AI scripts, images, voice, subtitles, MP4 files, or publish to YouTube.

## Media Asset Studio
- Uploads image/audio files per storyboard scene and stores their blobs in IndexedDB on the current browser/device.
- Stores local character description cards per video.
- Exports a basic SRT subtitle file using each scene caption and duration, plus a JSON asset manifest (metadata only).
- Binary assets can be downloaded individually. They are not included in the JSON project backup.
- Storage quota is browser/device dependent. This module does not generate media, synthesize speech, render MP4, or guarantee character consistency.
