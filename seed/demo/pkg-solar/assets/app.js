const canvas = document.getElementById("sky");
const ctx = canvas.getContext("2d");
const panel = document.getElementById("panel");

let planets = [];
let stars = [];
let paused = false;
let speed = 1;
let t = 0;
let selected = "earth";

const DPR = Math.min(devicePixelRatio || 1, 2);

function resize() {
  canvas.width = innerWidth * DPR;
  canvas.height = innerHeight * DPR;
  canvas.style.width = innerWidth + "px";
  canvas.style.height = innerHeight + "px";
  stars = Array.from({ length: 160 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    r: Math.random() * 1.4 + 0.3,
    a: Math.random() * 0.6 + 0.2,
  }));
}
addEventListener("resize", resize);
resize();

function center() {
  return { x: canvas.width * 0.42, y: canvas.height * 0.52, k: Math.min(canvas.width, canvas.height) / 900 };
}

function drawStarfield() {
  for (const s of stars) {
    ctx.globalAlpha = s.a;
    ctx.fillStyle = "#dfe9ff";
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * DPR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawSun(c, time) {
  const r = 26 * c.k;
  const glow = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r * 3.4);
  glow.addColorStop(0, "rgba(255, 214, 120, .95)");
  glow.addColorStop(0.35, "rgba(255, 160, 40, .35)");
  glow.addColorStop(1, "rgba(255, 140, 0, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r * 3.4, 0, Math.PI * 2);
  ctx.fill();

  const core = ctx.createRadialGradient(c.x - r * 0.3, c.y - r * 0.3, r * 0.2, c.x, c.y, r);
  core.addColorStop(0, "#fff6d8");
  core.addColorStop(1, "#ffb02e");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(c.x, c.y, r * (1 + Math.sin(time * 2) * 0.012), 0, Math.PI * 2);
  ctx.fill();
}

function drawOrbit(c, R) {
  ctx.strokeStyle = "rgba(140, 170, 230, .16)";
  ctx.lineWidth = 1 * DPR;
  ctx.beginPath();
  ctx.arc(c.x, c.y, R, 0, Math.PI * 2);
  ctx.stroke();
}

function drawPlanet(p, c, pos, active) {
  const r = p.radius * c.k;
  if (active) {
    ctx.strokeStyle = "rgba(122, 168, 255, .85)";
    ctx.lineWidth = 1.6 * DPR;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r + 7 * c.k, 0, Math.PI * 2);
    ctx.stroke();
  }
  const g = ctx.createRadialGradient(pos.x - r * 0.35, pos.y - r * 0.4, r * 0.2, pos.x, pos.y, r);
  g.addColorStop(0, "#ffffff33");
  g.addColorStop(0.25, p.color);
  g.addColorStop(1, "#00000055");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
  ctx.fill();

  if (p.key === "saturn") {
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(-0.4);
    ctx.strokeStyle = "rgba(233, 216, 170, .75)";
    ctx.lineWidth = 2.4 * DPR;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.9, r * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function frame(now) {
  if (!paused) t += (now - (frame.last || now)) / 1000 * 0.35 * speed;
  frame.last = now;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawStarfield();
  const c = center();
  drawSun(c, t);

  const positions = { sun: { ...c } };
  for (const p of planets) {
    const R = p.orbit * c.k * 1.9;
    drawOrbit(c, R);
    const a = t * p.speed + p.orbit;
    positions[p.key] = { x: c.x + Math.cos(a) * R, y: c.y + Math.sin(a) * R * 0.62 };
  }
  for (const p of planets) drawPlanet(p, c, positions[p.key], p.key === selected);

  frame.positions = positions;
  requestAnimationFrame(frame);
}

function showPlanet(key) {
  selected = key;
  const p = planets.find((x) => x.key === key);
  if (!p) {
    document.getElementById("p-name").textContent = "太阳";
    document.getElementById("p-dist").textContent = "—";
    document.getElementById("p-year").textContent = "—";
    document.getElementById("p-size").textContent = "1,392,700 km";
    document.getElementById("p-moons").textContent = "8 大行星";
    document.getElementById("p-note").textContent = "太阳是太阳系唯一的恒星，占系统总质量的 99.86%。";
    return;
  }
  document.getElementById("p-name").textContent = p.name;
  document.getElementById("p-dist").textContent = p.dist;
  document.getElementById("p-year").textContent = p.year;
  document.getElementById("p-size").textContent = p.size;
  document.getElementById("p-moons").textContent = p.moons;
  document.getElementById("p-note").textContent = p.note;
  panel.animate(
    [{ transform: "translateY(6px)", opacity: 0.4 }, { transform: "none", opacity: 1 }],
    { duration: 260, easing: "cubic-bezier(.2,0,0,1)" }
  );
}

canvas.addEventListener("pointerdown", (e) => {
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * DPR;
  const y = (e.clientY - rect.top) * DPR;
  const c = center();
  const pos = frame.positions || {};
  let hit = "sun";
  let best = 26 * c.k + 12;
  for (const p of planets) {
    const q = pos[p.key];
    if (!q) continue;
    const d = Math.hypot(q.x - x, q.y - y);
    const r = p.radius * c.k + 10;
    if (d < r && d < best) {
      best = d;
      hit = p.key;
    }
  }
  showPlanet(hit);
});

document.getElementById("toggle").addEventListener("click", (e) => {
  paused = !paused;
  e.target.textContent = paused ? "继续" : "暂停";
});

document.getElementById("speed").addEventListener("click", (e) => {
  speed = speed === 1 ? 2.5 : speed === 2.5 ? 0.35 : 1;
  e.target.textContent = speed + "×";
});

fetch("assets/planets.json")
  .then((r) => r.json())
  .then((data) => {
    planets = data;
    showPlanet(selected);
    requestAnimationFrame(frame);
  })
  .catch(() => {
    document.getElementById("p-note").textContent = "数据加载失败，请刷新重试";
  });
