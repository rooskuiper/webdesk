const fullscreenBtn = document.getElementById("fullscreen-btn");
fullscreenBtn?.addEventListener("click", () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen();
  } else {
    document.exitFullscreen();
  }
});

function updateClock() {
  const now = new Date();
  const seconds = now.getSeconds();
  const minutes = now.getMinutes() + seconds / 60;
  const hours = (now.getHours() % 12) + minutes / 60;

  const hourDeg = hours * 30;     // 360deg / 12 hours
  const minuteDeg = minutes * 6; // 360deg / 60 minutes

  document.getElementById("hour-hand").style.transform = `rotate(${hourDeg}deg)`;
  document.getElementById("minute-hand").style.transform = `rotate(${minuteDeg}deg)`;
}

updateClock();
setInterval(updateClock, 1000);

document.addEventListener("DOMContentLoaded", () => {
  window.initPageTutorial?.({
    storageKey: "webdesk_tutorial_seen_home",
    enabled: Boolean(window.SHOW_HOME_TUTORIAL),
    steps: [
      {
        selector: ".hotspot--notebook",
        title: "Notitieboek",
        text: "Klik hier om je notitieboek te openen en per collectie of onderwerp notities te schrijven.",
      },
      {
        selector: ".hotspot--planner",
        title: "Kalender",
        text: "Open hier je weekkalender, gekoppelde agenda's, weektaken en snelle notities.",
      },
      {
        selector: "#fullscreen-btn",
        title: "Volledig scherm",
        text: "Schakel de weergave op volledig scherm in of uit voor meer werkruimte.",
      },
      {
        selector: ".logout-btn",
        title: "Uitloggen",
        text: "Log uit van je account wanneer je klaar bent.",
      },
    ],
  });
});
