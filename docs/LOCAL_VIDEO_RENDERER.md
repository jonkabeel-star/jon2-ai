# Jon2 browser-local video renderer

## What it does
The standalone page `local-video-renderer.html` composes 1–60 user-selected image files into a video inside the browser. Each image is displayed for a bounded duration, cropped to fill a 16:9 canvas, and overlaid with the supplied title and a progress indicator. An optional user-selected audio file is decoded through Web Audio and included in the recorded media stream.

## Run
Open `local-video-renderer.html` from a supported Jon2 Preview deployment, choose images in the desired order, optionally select an audio track, choose the output resolution, and start rendering. Keep the page in the foreground until the download link appears. The renderer creates an object URL for the resulting MP4 or WebM file; the user downloads it directly from the browser.

## Privacy and limits
- Images and audio are read as local files and object URLs. This page contains no upload request, remote generation provider, analytics call, or server-side media storage.
- The renderer does not generate AI images, scripts, or narration. It composes only the media supplied by the user.
- Supported codecs and MediaRecorder behavior vary by browser and device. The actual target-device recording flow must be manually tested on iPhone Safari before declaring iOS compatibility.
- Backgrounding or locking the phone can pause browser animation/timers. Keep the page open and active until recording finishes.
- The result is MP4 or WebM depending on the browser's supported MediaRecorder MIME type. Verify the downloaded extension and playback before uploading it elsewhere.
- This feature does not connect to YouTube and cannot publish or schedule videos.

## Automated checks
Run `npm run test:local-renderer`. The tests cover render-plan bounds, duration limits, supported dimensions, centered image cropping, and MIME-type selection. These tests do not replace a real browser recording test.
