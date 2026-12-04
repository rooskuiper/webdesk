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
