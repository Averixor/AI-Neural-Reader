/* Keep the offscreen document alive while Local Neural is busy.
 * Chrome closes AUDIO_PLAYBACK offscreen docs after 30s without audio;
 * a running Worker (WORKERS reason) extends lifetime through long synthesis
 * and paused playback. */
setInterval(() => {
  // Intentionally empty — timer keeps the worker event loop alive.
}, 15000);
