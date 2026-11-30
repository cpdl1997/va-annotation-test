// Deploy-time settings. make_deploy.py ships a production copy (ALLOW_DEV=false, BACKEND="worker").
window.STUDY = {
  BACKEND: "worker",                 // "worker" (production) | "local" (no server; dev/testing only, needs ALLOW_DEV)
  WORKER_URL: "https://pairwise-study-staging.soumyasarkar.workers.dev",                   // e.g. https://pairwise-study.<account>.workers.dev
  PLAYLIST_SET: "main",             // "main" | "test" (participant entry uses main; synthetic staging can use either set)
  VIDEO_BASE_URL: "https://pub-7315fa539539426aaf26d4e6616725a7.r2.dev/videos/",
  PLAYLIST_BASE: "playlists/playlist_",   // local preview only; published sessions receive trials from the Worker
  ALLOW_DEV: true,                  // ?dev=1 tools (skip button, ?local, ?videos=, ?plbase=). MUST be false in production
  MIN_WIDTH: 1000,
  PRELOAD_AHEAD: 2,                 // trials whose clips are fetched in advance
  MIN_WATCH_SEC: 7,                 // seconds every clip must have played (it loops if shorter) before the first answer unlocks
  HEARTBEAT_MS: 30000
};
