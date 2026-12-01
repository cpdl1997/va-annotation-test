// Page flow: device gate -> consent -> instructions -> start (backend) -> trials -> finish -> Prolific.
(async function () {
  const S = window.STUDY;
  const q = new URLSearchParams(location.search);
  const qtPreview = S.ALLOW_DEV && q.get("qt") === "1";
  if(qtPreview && !q.has("PROLIFIC_PID")){
    let id=sessionStorage.getItem("qt-staging-id");
    if(!id){id="test_qt_"+crypto.randomUUID();sessionStorage.setItem("qt-staging-id",id);}
    q.set("PROLIFIC_PID",id);
  }
  const dev = S.ALLOW_DEV && q.get("dev") === "1";
  // Query overrides belong only to the loopback development server.
  if (S.ALLOW_DEV && ["localhost", "127.0.0.1"].includes(location.hostname) && S.BACKEND === "local") {
    if (q.get("worker")) { S.BACKEND = "worker"; S.WORKER_URL = q.get("worker"); }
    if (q.get("videos")) S.VIDEO_BASE_URL = q.get("videos");
    if (q.get("plbase")) S.PLAYLIST_BASE = q.get("plbase");
    if (q.get("set")) S.PLAYLIST_SET = q.get("set");
  }
  const root = document.getElementById("root");
  const esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const message = (html) => { root.innerHTML = `<div class="page">${html}</div>`; };
  const page = (html, label) => new Promise((res) => {
    root.innerHTML = `<div class="page">${html}<div class="actions"><button class="primary" id="go">${esc(label)}</button></div></div>`;
    root.querySelector("#go").onclick = () => res();
  });

  if(S.ALLOW_DEV && q.has("qt") && q.get("qt") !== "1"){
    message("<h2>Unknown qualification link</h2><p>Use qt=1 for qualification only, or remove qt for the combined study. Keep your test ID to resume your saved visit.</p>");return;
  }
  let pid = q.get("PROLIFIC_PID") || (dev && S.BACKEND === "local" ? "dev_local" : "");
  if (S.ALLOW_DEV && (!/^(dev|test)[a-z0-9_-]{0,60}$/i.test(pid) || q.has("SESSION_ID") || q.has("STUDY_ID"))) {
    message("<h2>This preview takes synthetic test IDs only.</h2>"); return;
  }
  const valid = S.ALLOW_DEV || /^[0-9a-f]{24}$/.test(pid);
  if (!valid) { message("<h2>Please open this study from Prolific.</h2><p>The link needs your Prolific ID, which is added automatically when you start the study there.</p>"); return; }
  if (window.innerWidth < S.MIN_WIDTH || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
    message("<h2>Please open this study on a desktop or laptop computer with a larger window, then reopen it from Prolific.</h2>"); return;
  }

  const session = {
    pid, study_id: q.get("STUDY_ID") || "", session_id: q.get("SESSION_ID") || "",
    client: { study_started_local: studyUI.localTime(), ua: navigator.userAgent, screen: [screen.width, screen.height], dpr: window.devicePixelRatio, webdriver: !!navigator.webdriver }
  };
  const api = makeBackend(session); session.api = api;

  await page(`<h2>Information and consent</h2>
    <p><b>Purpose.</b> This is a research study on how people judge the quality of AI-edited videos. You will compare pairs of edited videos made from the same source video and an editing instruction, and choose which edit is better.</p>
    <p><b>What you will do.</b> Watch short video clips and answer a few simple questions for each comparison, on a desktop or laptop computer. For a visit with qualification, allow up to 30 minutes including a break. The Prolific listing gives the estimate and reward for your visit. A qualification visit includes a viewing check, a captioned demonstration, rules and edge cases, equipment questions, three questions about the demo, and nine scored comparisons. The colour pictures in the online viewing check load from the P.910 authors’ hosting. Three of those also ask about a visible detail. Some qualification clips contain changes made by the research team to illustrate a specific difference. You can replay the videos.</p>
    <p><b>Your data.</b> We record your Prolific ID, your study and submission IDs, qualification outcomes (including viewing-check pass/fail when applicable), your answers and revisions, time spent on comparisons, left and right button click counts, local dates and times (with UTC offset) for study milestones and answers, operating system, browser, display resolution, screen size, audio equipment, and interaction counts such as mouse movements, key presses and switching tabs. We do not record audio, video or images of you. Your data is stored securely, used only for research, and your Prolific ID is removed or replaced by a code before any results are shared or published.</p>
    <p><b>Voluntary participation.</b> You must be 18 or older. Taking part is voluntary and you may stop at any time by closing this window; payment follows Prolific's rules for partial or incomplete submissions. Some viewers may experience eye strain or discomfort from edited motion. Pause or stop at any time. Please take a break between qualification and the main comparisons. Completing the skill test earns the advertised first-visit reward regardless of your score. Technical problems can be reported for payment review through Prolific.</p>
    <p><b>Questions.</b> Contact the research team through Prolific messaging.</p>
    <p>By clicking the button below you confirm that you are 18 or older, have read this information, and agree to take part.</p>`, "I agree and continue");
  session.client.consent_version = "2026-11-30-study-timing";
  session.client.consent_local = studyUI.localTime();
  session.client.consent_at = new Date().toISOString();
  await page(`<h2>Instructions</h2>
    <p>Each trial shows an original <b>source video</b> (amber frame, always in the middle), an <b>editing instruction</b>, and two edited versions, the <b>left</b> and <b>right</b> videos (blue frames).
    The three videos start together and loop in sync. Watch them for a few seconds, then choose which edited video, left or right, is better overall:
    it follows the instruction, keeps the rest of the source video intact, and looks natural and clean.</p>
    <ul><li>Use <b>Video size</b> to make the videos larger or smaller.</li>
    <li>The numbered buttons at the top let you go back to any earlier trial and change your answer before you submit.</li>
    <li>If your connection drops, your answers so far are kept: reopen the link from Prolific and you will continue where you stopped.</li>
    <li>Some trials also ask about the editing instruction. On every trial, choose the video you genuinely prefer.</li></ul>`, "Start");

  message("<p>Loading…</p>");
  let started;
  try { started = await api.start(); } catch (e) { message("<h3>Could not start the study (" + esc(e.message) + "). Please reload, or contact the researcher.</h3>"); return; }
  const done = (code, extra) => {
    const redirect = code && S.BACKEND === "worker" && !S.ALLOW_DEV && S.PLAYLIST_SET === "main";
    const tail = redirect ? "<p>Returning you to Prolific…</p>"
      : S.ALLOW_DEV || S.PLAYLIST_SET !== "main" ? "<p>(Dev/test run: no redirect to Prolific.)</p>"
      : "<p>Your answers were saved, but the completion code could not be issued automatically. Please message the researcher on Prolific.</p>";
    message(`<h2>Thank you!</h2><p>${extra || "Your answers have been saved."}</p>${tail}`);
    if (redirect) setTimeout(() => { window.location.href = "https://app.prolific.com/submissions/complete?cc=" + encodeURIComponent(code); }, 1500);
  };
  if (started.status === "finished") { done(started.code, "You have already completed this study."); return; }

  if (started.status === "qualification") {
    const result = await new Promise(resolve => window.runQualification({
      container:root, draftKey:started.draftKey, initial:started.qualification, media:S.VIDEO_BASE_URL,
      allowDemoSeek:S.ALLOW_DEV && q.get("demoSeek")==="1",
      send:async input=>{
        const reply = await api.qualify(input);
        return {...reply.qualification, admitted:reply.admitted, code:reply.code};
      },
      onDone:resolve
    }));
    if (!result.admitted) { done(result.code, "Your visit has ended. Please return to Prolific to complete this submission."); return; }
    if(qtPreview){message("<h2>Qualification complete</h2><p>Your staging qualification was saved.</p>");return;}
    await page("<h2>Qualification complete</h2><p>Please take a break if you wish. When you are ready, continue to the main comparisons. They ask for your own preference.</p>", "Continue to comparisons");
    try { started = await api.start(); }
    catch (e) { message("<p>Your qualification was saved. Reopen the study from Prolific to continue.</p>"); return; }
    if (started.status === "finished") { done(started.code); return; }
  }
  if(qtPreview){message("<h2>Qualification complete</h2><p>This rehearsal is already saved. Use a new private browser session for another attempt.</p>");return;}
  let trials = started.trials;
  try {
    if (S.BACKEND === "local") {
      const { orderTrials } = await import("./order.js");
      const r = await fetch(S.PLAYLIST_BASE + started.playlist_id + ".json");
      if (!r.ok) throw new Error("playlist " + started.playlist_id + " HTTP " + r.status);
      trials = orderTrials(await r.json(), pid + "|" + started.playlist_id);
    }
    if (!Array.isArray(trials) || !trials.length) throw new Error("empty playlist");
  } catch (e) { message("<h3>Could not load the study (" + esc(e.message) + "). Please contact the researcher.</h3>"); return; }

  session.answers = started.answers || {};
  let rehearsalCount;
  if (S.ALLOW_DEV) {
    const total = trials.length;
    const minimum = trials.reduce((n, t, i) => session.answers[t.id] ? i + 1 : n, 1);
    const key = ["rehearsal-count", S.WORKER_URL, S.PLAYLIST_SET, pid, started.playlist_id].join("|");
    let previous;
    try { previous = localStorage.getItem(key); } catch {}
    const suggested = Number(q.get("n") || previous);
    const initial = Number.isInteger(suggested) && suggested >= 1 ? Math.min(total, Math.max(minimum, suggested)) : total;
    const selected = page(`<h2>Main-study rehearsal</h2>
      <label for="rehearsal-count">Number of main-study comparisons</label>
      <div class="rehearsal-count"><input id="rehearsal-count" type="range" min="${minimum}" max="${total}" step="1" value="${initial}">
      <output for="rehearsal-count" id="rehearsal-value">${initial} of ${total}</output></div>
      ${minimum > 1 ? "<p>The minimum includes your saved answers.</p>" : ""}`, "Start comparisons");
    const slider = root.querySelector("#rehearsal-count");
    slider.oninput = () => { root.querySelector("#rehearsal-value").value = slider.value + " of " + total; };
    await selected;
    const count = slider.valueAsNumber;
    try { localStorage.setItem(key, String(count)); } catch {}
    const link = new URL(location.href);
    link.searchParams.set("n", String(count));
    try { history.replaceState(history.state, "", link); } catch { /* Some local previews restrict URL updates. */ }
    if (count < total) {
      rehearsalCount = count;
      trials = trials.slice(0, count);
    }
  }
  root.innerHTML = "";
  window.startRunner({
    container: root, trials, api, session, dev, rehearsalCount, videoBase: S.VIDEO_BASE_URL,
    onFinished: (res, info) => done(res.code, info.early ? `Dev early submit: ${info.answered} of ${info.total} answered.` : ""),
  });
})();
