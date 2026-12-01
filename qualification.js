// Participant UI. Public state contains only the current screen and its available choices.
window.runQualification = function ({container, initial, media, send, onDone, draftKey, allowDemoSeek=false}) {
  const directions = ["Right", "Upper right", "Up", "Upper left", "Left", "Lower left", "Down", "Lower right"];
  const make = (tag, text) => {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  let state = initial, group = null, disposed = false, busy = false;
  let disposeScreen = () => {};
  function reset() {
    disposeScreen();
    disposeScreen = () => {};
    if (group) group.destroy();
    group = null;
    container.replaceChildren();
  }
  function render() {
    reset();
    if (state.stage === "done") { disposed = true; onDone(state); return; }
    const page = make("section");
    page.className = state.stage === "trial" ? "qualification trial-page" : "qualification page";
    container.append(page);
    const heading = s => page.append(make("h2", s));
    const para = s => page.append(make("p", s));
    const status = make("p"); status.setAttribute("role","status");
    const actions = make("div"); actions.className = "actions";
    const button = (parent, label, fn) => {
      const el = make("button",label); el.type = "button"; el.onclick = fn; parent.append(el); return el;
    };
    async function save(fields) {
      if (busy || disposed) return;
      busy = true;
      page.setAttribute("aria-busy","true");
      status.textContent = "Saving…";
      try {
        const revision = state.revision;
        state = await send({revision, saved_local:window.studyUI.localTime(), ...fields});
        if (draftKey && state.revision !== revision) {
          try { sessionStorage.removeItem(draftKey); } catch {}
        }
        busy = false;
        render();
      } catch (e) {
        status.textContent = "Could not continue. " + e.message + " Your selections are still here.";
      } finally { busy = false; page.removeAttribute("aria-busy"); }
    }
    function instructionVideo(parent,onComplete) {
      const frame=make("div"), video=make("video");
      frame.className="instruction-player"; parent.append(frame); frame.append(video);
      video.playsInline=true; video.preload=onComplete?"auto":"none"; video.src=media+state.demo;
      video.controls=allowDemoSeek;
      function watched() {
        const ranges=video.played;
        return ranges.length && ranges.start(0)<0.15 ? ranges.end(0) : 0;
      }
      if (!allowDemoSeek) {
        video.disablePictureInPicture=true;
        const controls=make("div"); controls.className="qual-options";frame.append(controls);
        const toggle=button(controls,"Play video",()=>{
          if(video.paused) video.play().catch(()=>{status.textContent="Playback could not start. Select Play video to retry.";});
          else video.pause();
        });
        video.onplay=()=>{toggle.textContent="Pause video";};
        video.onpause=()=>{toggle.textContent=video.ended?"Replay video":"Play video";};
        video.onratechange=()=>{if(video.playbackRate!==1)video.playbackRate=1;};
        video.onseeking=()=>{const end=watched(); if(video.currentTime>end+0.15)video.currentTime=end;};
        const progress=make("progress");progress.max=1;progress.value=0;
        progress.setAttribute("aria-label","Instruction video playback progress"); controls.append(progress);
        video.ontimeupdate=()=>{if(video.duration)progress.value=video.currentTime/video.duration;};
        if(document.fullscreenEnabled)button(controls,"Full screen",()=>frame.requestFullscreen().catch(()=>{}));
        const visible=()=>{if(document.hidden)video.pause();};
        document.addEventListener("visibilitychange",visible);
        disposeScreen=()=>{document.removeEventListener("visibilitychange",visible);video.pause();};
      }
      video.onended=()=>{
        if(onComplete && (allowDemoSeek || watched()>=video.duration-0.25))onComplete(watched());
      };
      video.onerror=()=>{status.textContent="The demo could not load. Reload or use the technical exit.";};
    }
    if (state.stage === "entry") {
      heading("Before you watch");
      para("Use a desktop or laptop and your usual glasses or contact lenses. The viewing check comes first. The seven sections include a video demonstration, instructions, equipment questions and nine comparisons. Three pairs also ask about something visible in the footage. Some qualification clips were adjusted by the researchers so there is a clear difference to look for. Use your own judgment without AI assistance.");
      para("Continue only if you are 18 or older, can read the English instructions, have normal or corrected-to-normal vision, have no colour vision deficiency, and have no history of seizures triggered by flashing lights or patterns. If any condition does not apply or you are unsure, you may finish here before seeing any footage.");
      button(actions,"I meet these conditions",()=>save({action:"entry",eligible:true}));
      button(actions,"Finish here",()=>save({action:"entry",eligible:false}));
      if (document.fullscreenEnabled) button(actions,"Use full screen",()=>(container.closest("#study-shell") || container).requestFullscreen().catch(()=>{}));
    } else if (state.stage === "vision") {
      heading("Check your viewing setup");
      if (state.attempt === 2) para("Please check your display setup and try once more. You may also finish here if the display is unsuitable.");
      const calibration=make("div"); page.append(calibration);
      calibration.append(make("p","Use your normal display colours, disable night tint, and sit 60 cm from the screen. Match the line to the long edge of a standard payment card (85.6 mm), or use a ruler. Keep the card in your hand. Nothing is photographed."));
      const slider = make("input"); slider.type = "range"; slider.min = "150"; slider.max = "720"; slider.value = "324";
      const label = make("label","Adjust line width "); label.append(slider); calibration.append(label);
      const line = make("div"); line.className = "reference-line"; calibration.append(line);
      function resize() { line.style.width = slider.value + "px"; }
      slider.oninput = resize; resize();
      const panels = make("div"); page.append(panels);
      const ringAnswers = [];
      button(actions,"I have matched the line",()=>{
        actions.replaceChildren(); calibration.remove();
        const diameter = 5 * 600 * Math.tan(Math.PI * 1.5 / (180*60)) * Number(slider.value) / 85.6;
        function ring() {
          panels.replaceChildren();
          panels.append(make("p","Ring " + (ringAnswers.length+1) + " of 5. Choose the direction of the gap. Keep the same distance."));
          const field = make("div"); field.className = "ring-field";
          const ringImage = make("img");
          ringImage.alt = "Broken ring"; ringImage.style.width = diameter + "px"; ringImage.style.height = diameter + "px";
          field.append(ringImage); panels.append(field);
          const choices = make("div"); choices.className="qual-options"; panels.append(choices);
          const buttons = directions.map((text,i)=>button(choices,text,()=>{
            ringAnswers.push(i);
            if(ringAnswers.length<5) ring(); else plates();
          }));
          buttons.forEach(b=>b.disabled=true);
          ringImage.onload=()=>buttons.forEach(b=>b.disabled=false);
          ringImage.onerror=()=>{status.textContent="The viewing image did not load. Reload or use the technical exit.";};
          ringImage.src=media+state.ringImages[ringAnswers.length];
        }
        function plates() {
          panels.replaceChildren();
          panels.append(make("p","Enter the number you see in each picture. Enter X if you cannot make out a number."));
          const grid=make("div"); grid.className="vision-pictures"; panels.append(grid);
          const fields = state.images.map((name,i)=>{
            const box = make("label","Picture " + (i+1));
            const img = make("img"); img.referrerPolicy="no-referrer"; img.src = name.startsWith("https://") ? name : media+name; img.alt = "Coloured dot pattern "+(i+1);
            img.className="vision-plate"; const input = make("input"); input.maxLength=3; input.autocomplete="off";
            box.className="vision-picture"; box.append(img,input); grid.append(box); return {input,img};
          });
          button(actions,"Continue",()=>{
            if(fields.some(f=>!f.img.complete || !f.img.naturalWidth)) {status.textContent="A picture has not loaded. Reload or use the technical exit.";return;}
            if(fields.some(f=>!f.input.value.trim())) {status.textContent="Please answer both pictures.";return;}
            save({action:"vision",rings:ringAnswers,plates:fields.map(f=>f.input.value.trim())});
          });
        }
        ring();
      });
    } else if (state.stage === "demo") {
      heading("1 of 7 · Video demo");
      para("Watch three worked examples. The captions explain the choice on the second playback. You can replay or use full screen.");
      let watchedSeconds=0;
      const next=button(actions,"Continue to rules",()=>save({action:"continue",watchedSeconds,demoSeek:allowDemoSeek}));
      next.disabled=true;
      instructionVideo(page,seconds=>{watchedSeconds=seconds;next.disabled=false;});
    } else if (state.stage === "rules") {
      heading("2 of 7 · Rules and guidelines");
      para("Read the requested change. Use the original in the middle as your reference. Watch both edits through to the end.");
      para("Check whether the right object changes throughout, whether the rest of the scene stays intact, and whether the motion and picture look natural. Choose one edit overall.");
      para("Work independently. Replay as often as you need. The clips are silent.");
      button(actions,"Continue to edge cases",()=>save({action:"continue"}));
    } else if (state.stage === "edges") {
      heading("3 of 7 · How to handle edge cases");
      para("Both edits have faults? Weigh the requested change, preservation and quality together. A sharper edit can still change the wrong object.");
      para("The edits look tied? Replay and look at the last second and the background. If they still look equally good, give your closest personal preference.");
      para("A tile is blank or playback stalls? Try Replay or reload to resume. Use the technical exit if you cannot compare the clips. Pause or stop if you feel uncomfortable.");
      button(actions,"Continue to equipment",()=>save({action:"continue"}));
    } else if (state.stage === "setup") {
      heading("4 of 7 · Preliminary information");
      para("Describe the display you are using now. Measure screen size diagonally. Choose Unsure when needed. Audio equipment is recorded for context.");
      const labels={os:"Operating system",browser:"Browser",screenSize:"Screen diagonal",audio:"Audio equipment"};
      const form=make("form"); page.append(form);
      const inputs={};
      for(const [key,name] of Object.entries(labels)){
        const label=make("label",name+" "), select=make("select");
        select.append(new Option("Select an answer",""));
        for(const o of state.fields[key]) select.append(new Option(o,o));
        select.required=true;label.append(select);form.append(label,make("br"));inputs[key]=select;
      }
      const res=make("input"); res.required=true; res.maxLength=11;
      res.value=Math.round(screen.width*devicePixelRatio)+"x"+Math.round(screen.height*devicePixelRatio);
      const label=make("label","Display resolution (editable estimate, width x height in pixels, or Unsure) ");
      label.append(res);form.append(label); inputs.resolution=res;
      button(actions,"Save equipment",()=>{
        if(!form.reportValidity())return;
        const fields=Object.fromEntries(Object.entries(inputs).map(([k,e])=>[k,e.value]));
        fields.resolution=fields.resolution.replace(/\s/g,"").replace(/[×X]/,"x");
        if(!/^(?:[1-9][0-9]{1,4}x[1-9][0-9]{1,4}|Unsure)$/.test(fields.resolution)){
          status.textContent="Enter a resolution such as 1920x1080, or Unsure.";return;
        }
        save({action:"setup",fields});
      });
    } else if (state.stage === "lesson") {
      heading("5 of 7 · Questions about the instruction video");
      para(state.retry?"Review the demo and try the three questions again.":"Answer all three. You may replay the demonstration.");
      const details=make("details");details.append(make("summary","Replay instruction video"));
      instructionVideo(details);page.append(details);
      const choices=[];
      for(const [i,q] of state.questions.entries()){
        const field=make("fieldset");field.append(make("legend",q.q));page.append(field);
        for(const option of q.options){
          const radio=make("input");radio.type="radio";radio.name="lesson"+i;radio.onchange=()=>choices[i]=option;
          const label=make("label");label.append(radio,document.createTextNode(option));field.append(label);
        }
      }
      button(actions,"Check answers",()=>{
        if(!state.questions.every((_,i)=>choices[i])){status.textContent="Answer all three questions.";return;}
        save({action:"lesson",choices});
      });
    } else if (state.stage === "trial") {
      const t = state.trial, prior = state.answer;
      if(state.course) heading(state.position < 6 ? "6 of 7 · Content check "+(state.position-2)+" of 3" : "7 of 7 · Gold-standard pair "+(state.position-5)+" of 6");
      else heading((state.practice ? "Practice " + (state.position+1) + " of 3" : "Comparison " + (state.position-2) + " of 9"));
      para(window.studyUI.editingInstruction(t.prompt));
      const strip = make("div"); strip.className="qualification-videos"; page.append(strip);
      const videos = {};
      for (const [key,label] of [["left","Left edit"],["source","Original video (not edited)"],["right","Right edit"]]) {
        const tile=make("div"), video=make("video"); video.muted=true; video.playsInline=true; video.loop=true; video.preload="auto";
        if (key === "source") tile.className = "src";
        tile.append(make("strong",label),video); strip.append(tile); videos[key]=video;
      }
      let draft;
      if (draftKey) {
        try { draft = JSON.parse(sessionStorage.getItem(draftKey)); } catch {}
        if (draft?.revision !== state.revision) draft = null;
      }
      const stats = {...(prior?.stats || {}), ...(draft?.stats || {})};
      stats.sample_opened_local ??= window.studyUI.localTime();
      stats.left_clicks ??= 0;
      stats.right_clicks ??= 0;
      const previousMs = stats.visible_ms || 0;
      const clock = window.studyUI.visibleClock();
      let choice=draft?.choice ?? prior?.choice, fact=draft?.fact ?? prior?.fact, watched=!!prior, paused=false;
      function remember() {
        stats.visible_ms = previousMs + clock.read();
        if (draftKey) {
          try { sessionStorage.setItem(draftKey, JSON.stringify({revision:state.revision, stats, choice, fact})); } catch {}
        }
      }
      remember();
      window.addEventListener("pagehide", remember);
      const controls = make("div"); controls.className="qual-options"; page.append(controls);
      let resumeOnReturn=false;
      const playback = button(controls,"Pause",()=>{
        if(busy)return;
        if(paused) {if(videos.source.getAttribute("src"))play(true);else loadClips();}
        else {current.pause(); paused=true; playback.textContent="Play"; playbackStatus.textContent="Paused. Select Play to continue.";}
      });
      const replay=button(controls,"Replay",()=>videos.source.getAttribute("src") ? play(false) : loadClips());
      const playbackStatus=make("p"); playbackStatus.setAttribute("role","status"); controls.after(playbackStatus);
      para("Which edit better follows the instruction, keeps the rest of the original, and looks natural throughout?");
      const answers = make("div"); answers.className="qual-options"; page.append(answers);
      const sides = ["left","right"].map(side=>button(answers,side==="left"?"Left edit":"Right edit",()=>{
        if (busy || !watched) return;
        stats[side+"_clicks"]++;
        stats.last_click_local = window.studyUI.localTime();
        stats.first_click_local ??= stats.last_click_local;
        choice=side; remember(); refresh();
      }));
      const factArea = make("div"); page.append(factArea);
      const radios = [];
      if (t.question) {
        const field=make("fieldset");field.append(make("legend",t.question));factArea.append(field);
        t.options.forEach(option=>{
          const label=make("label"), inp=make("input"); inp.type="radio";inp.name="observation";
          inp.checked=fact===option;inp.onchange=()=>{fact=option;remember();refresh();};
          label.append(inp,document.createTextNode(" "+option));field.append(label);radios.push(inp);
        });
      }
      const next = button(actions,state.practice?"Check my answer":"Save comparison",()=>{remember();save({action:"answer",choice,fact,stats:{...stats}});});
      function refresh() {
        sides.forEach((b,i)=>{b.disabled=!watched;b.setAttribute("aria-pressed",String(choice===["left","right"][i]));});
        factArea.hidden=!choice;
        radios.forEach(r=>r.disabled=!watched);
        next.disabled=!watched || !choice || (t.question && !fact);
      }
      group = new window.StudySyncGroup([videos.source,videos.left,videos.right],loops=>{
        if (!watched && loops >= .99) {watched=true;playbackStatus.textContent="";refresh();}
      });
      const current=group;
      const cache=location.protocol==="file:" ? null : new window.StudyClipCache(media);
      async function loadClips(){
        playback.disabled=true; replay.disabled=true;
        playbackStatus.textContent="Loading all three clips…";
        const keys=["source","left","right"];
        try {
          const urls=await Promise.all(keys.map(k=>cache ? cache.get(t[k]) : media+t[k]));
          if(current!==group)return;
          if(urls.some(url=>!url))throw new Error("Offline");
          keys.forEach((k,i)=>{videos[k].src=urls[i];});
          if(!document.hidden)play(false);
          else {resumeOnReturn=true; paused=true;playback.textContent="Play";}
        } catch {
          if(current!==group)return;
          playbackStatus.textContent="Clips could not load. Reconnect and select Replay.";
          paused=true;playback.textContent="Play";
        } finally {
          if(current===group){playback.disabled=false;replay.disabled=false;}
        }
      }
      async function play(keep) {
        paused=false; playback.textContent="Pause";
        playbackStatus.textContent="Starting all three videos…";
        if(!keep) Object.values(videos).forEach(v=>{if(v.error)v.load();});
        try {
          const ok=await current.start(keep);
          if(group!==current || ok===undefined)return;
          paused=!ok; playback.textContent=ok?"Pause":"Play";
          playbackStatus.textContent=ok?(watched?"":"Watch the full clip before choosing."):"Select Play to start all three videos.";
        } catch {
          if(group!==current)return;
          paused=true;playback.textContent="Play";playbackStatus.textContent="Playback stopped. Select Replay to reload the clips and try again.";
          Object.values(videos).forEach(v=>v.load());
        }
      }
      const visible=()=>{
        if(document.hidden){
          resumeOnReturn=!paused;
          current.pause();paused=true;playback.textContent="Play";
          if(resumeOnReturn) playbackStatus.textContent="Paused while this tab is hidden.";
        } else if(resumeOnReturn && videos.source.getAttribute("src")){
          resumeOnReturn=false;play(true);
        }
      };
      document.addEventListener("visibilitychange",visible);
      disposeScreen=()=>{
        window.removeEventListener("pagehide", remember);
        clock.stop();
        document.removeEventListener("visibilitychange",visible);cache?.retain(new Set());
      };
      refresh();loadClips();
    } else if (state.stage === "feedback") {
      heading("Practice feedback");
      para("In this example the "+state.side+" edit fits the instruction better. "+state.evidence);
      button(actions,state.position===2?"Begin scored comparisons":"Next practice",()=>save({action:"continue"}));
    } else if (state.stage === "review") {
      heading("Review your nine comparisons");
      para("You can reopen any comparison and change your answer before submitting.");
      const list=make("div");list.className="qual-options";page.append(list);
      state.choices.forEach((v,i)=>button(list,(i+1)+" · "+v,()=>save({action:"edit",at:i+3})));
      button(actions,"Submit qualification",()=>save({action:"submit"}));
    }
    page.append(actions,status);
    if (state.stage !== "entry") {
      const details=make("details"), title=make("summary","Playback or display problem");
      details.append(title,make("p","You can end this visit here if a technical problem prevents you from continuing."));
      button(details,"End for a technical reason",()=>save({action:"technical"}));page.append(details);
    }
  }
  render();
};
