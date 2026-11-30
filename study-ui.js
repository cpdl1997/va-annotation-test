// The same clock and appearance controls are used by qualification and the main study.
(() => {
  function localTime(date = new Date()) {
    const offset = -date.getTimezoneOffset();
    const pad = n => String(n).padStart(2, "0");
    const wall = new Date(date.getTime() + offset * 60000).toISOString().slice(0, -1);
    return wall + (offset < 0 ? "-" : "+") + pad(Math.floor(Math.abs(offset) / 60)) + ":" + pad(Math.abs(offset) % 60);
  }

  // Time in the visible document, including reading, loading and paused playback.
  function visibleClock() {
    let elapsed = 0, since = performance.now(), visible = !document.hidden;
    function read() {
      const now = performance.now();
      if (visible) elapsed += now - since;
      since = now;
      visible = !document.hidden;
      return Math.round(elapsed);
    }
    document.addEventListener("visibilitychange", read);
    return {read, stop() { document.removeEventListener("visibilitychange", read); return read(); }};
  }

  window.studyUI = {localTime, visibleClock};
  const picker = document.querySelector("#study-theme");
  if (!picker) return;
  const system = matchMedia("(prefers-color-scheme: dark)");
  try {
    const saved = localStorage.getItem("study-theme");
    if (["light", "dark"].includes(saved)) picker.value = saved;
  } catch { /* A storage restriction still permits an in-page selection. */ }
  function apply() {
    document.documentElement.dataset.theme = picker.value === "system" ? (system.matches ? "dark" : "light") : picker.value;
  }
  picker.addEventListener("change", () => {
    apply();
    try { localStorage.setItem("study-theme", picker.value); } catch {}
  });
  system.addEventListener("change", apply);
  apply();
})();
