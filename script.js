// The cards, photos and message are encrypted in locked.js.
// Edit them in private/content.py, then run: python3 private/lock.py

/* ========== SETUP ========== */

const find = (selector) => document.querySelector(selector);

const gate = find(".gate");
const packArea = find(".pack-area");
const pack = find(".pack");
const deckArea = find(".deck-area");
const deck = find(".deck");
const message = find(".message");

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Shows one scene and hides the others.
function show(scene) {
  for (const each of [gate, packArea, deckArea, message]) {
    each.hidden = each !== scene;
  }
}

// Plays an animation and resolves when it ends.
function play(element, keyframes, duration, easing = "ease") {
  return element.animate(keyframes, { duration, easing, fill: "forwards" }).finished;
}

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

/* ========== 0. SECURITY QUESTION ========== */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun",
                "jul", "aug", "sep", "oct", "nov", "dec"];

// Turns "01/02/30", "1-2-2030", "01022030" or "Jan 2nd, 2030" into "1/2/2030".
function tidyDate(typed) {
  const named = typed.toLowerCase().match(new RegExp(MONTHS.join("|")));
  let numbers = typed.match(/\d+/g) || [];

  if (numbers.length === 1 && /^\d{6}(\d{2})?$/.test(numbers[0])) {
    const run = numbers[0];
    numbers = [run.slice(0, 2), run.slice(2, 4), run.slice(4)];
  }
  if (named) numbers = [MONTHS.indexOf(named[0]) + 1, ...numbers];
  if (numbers.length !== 3) return "";

  const [month, day, year] = numbers.map(Number);
  return `${month}/${day}/${year < 100 ? year + 2000 : year}`;
}

// Dates become month/day/year. Any other answer keeps only its letters and
// numbers, in lower case. Must match tidy_answer in private/lock.py.
function tidyAnswer(typed) {
  return tidyDate(typed) ||
    typed.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

// Returns the private content, or null if the password is wrong.
async function unlock(password) {
  const bytes = Uint8Array.from(atob(LOCKED.data), (c) => c.charCodeAt(0));
  const salt = bytes.slice(0, 16);
  const iv = bytes.slice(16, 32);
  const check = bytes.slice(32, 64);
  const data = bytes.slice(64);

  const typedKey = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const keys = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: LOCKED.rounds }, typedKey, 512);

  const checkKey = await crypto.subtle.importKey(
    "raw", keys.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signed = new Uint8Array([...salt, ...iv, ...data]);
  if (!(await crypto.subtle.verify("HMAC", checkKey, check, signed))) return null;

  const dataKey = await crypto.subtle.importKey(
    "raw", keys.slice(0, 32), "AES-CBC", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-CBC", iv }, dataKey, data);
  return JSON.parse(new TextDecoder().decode(plain));
}

// Anything in (parentheses) gets the letter's normal font.
function signatureLine(text) {
  const line = make("p");
  for (const part of text.split(/(\(.*?\))/)) {
    line.append(part.startsWith("(") ? make("span", "signature-aside", part) : part);
  }
  return line;
}

let cards = []; // filled in once the password is right

gate.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = gate.querySelector("button");
  const error = find(".gate-error");
  if (button.disabled) return;

  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Checking...";
  error.textContent = "";

  let content = null;
  let problem = "Not quite, try again! (MM/DD/YYYY)";
  try {
    const password = tidyAnswer(find("#answer").value);
    if (password) content = await unlock(password);
  } catch (failure) {
    console.error(failure);
    problem = "Something went wrong. Try reloading the page.";
  }
  button.disabled = false;
  button.textContent = label;

  if (content) {
    cards = content.cards;
    find(".message h2").textContent = content.messageTitle;
    find(".message-text").replaceChildren(
      ...content.message.map((paragraph) => make("p", "", paragraph)));
    find(".signature").replaceChildren(
      ...(content.signature || []).map(signatureLine));
    find("#answer").blur(); // closes the phone keyboard
    show(packArea);
    pack.focus({ preventScroll: true });
    return;
  }

  error.textContent = problem;
  if (!reducedMotion) {
    gate.animate(
      { transform: ["none", "translateX(-8px)", "translateX(8px)", "translateX(-5px)", "none"] },
      350
    );
  }
});

/* ========== 1. OPENING THE PACK ========== */

let opening = false;

async function openPack() {
  if (opening) return;
  opening = true;
  document.body.classList.add("busy");

  if (reducedMotion) {
    await play(pack, { opacity: [1, 0] }, 400);
  } else {
    await play(pack, {
      transform: ["none", "rotate(-2deg)", "rotate(2deg)", "rotate(-3deg)", "rotate(3deg)", "none"],
    }, 500);
    await tearPack();
  }

  buildDeck();
  show(deckArea);
  deck.focus({ preventScroll: true });
  deck.animate(
    reducedMotion
      ? { opacity: [0, 1] }
      : { opacity: [0, 1], transform: ["translateY(60px) scale(0.9)", "none"] },
    { duration: 500, easing: "ease-out" }
  );

  // Put the pack back together, ready for a restart.
  pack.getAnimations().forEach((animation) => animation.cancel());
  pack.style.clipPath = "";
  document.body.classList.remove("busy");
  opening = false;
}

// Splits the pack along a jagged line: a copy shows the strip above the
// line, and the real pack shows everything below it.
async function tearPack() {
  const line = [];
  for (let x = 0; x <= 100; x += 5) {
    line.push(`${x}% ${x % 10 ? 17 : 14}%`);
  }

  const strip = pack.cloneNode(true);
  strip.setAttribute("aria-hidden", "true");
  strip.removeAttribute("tabindex");
  Object.assign(strip.style, { position: "absolute", top: 0, left: 0 });
  strip.style.clipPath = `polygon(0% 0%, ${line.join(", ")}, 100% 0%)`;
  pack.style.clipPath = `polygon(${line.join(", ")}, 100% 100%, 0% 100%)`;
  packArea.append(strip);

  await Promise.all([
    play(strip, {
      transform: ["none", "translate(120px, -260px) rotate(35deg)"],
      opacity: [1, 0],
    }, 700, "ease-out"),
    play(pack, {
      transform: ["none", "none", "translateY(220px)"],
      opacity: [1, 1, 0],
    }, 900, "ease-in"),
  ]);
  strip.remove();
}

pack.addEventListener("click", openPack);
pack.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openPack();
  }
});

/* ========== 2. THE CARDS ========== */

let waiting = []; // cards still in the deck, top card first

function buildCard(data) {
  const card = make("article", "card");
  const header = make("div", "card-header");
  header.append(make("h2", "", data.title), make("span", "", data.corner));
  card.append(header);

  if (data.kind === "wrapped") {
    const body = make("div", "card-wrapped");
    body.append(
      make("strong", "card-number", data.number),
      make("p", "card-label", data.label),
      make("p", "card-subheading", data.subheading)
    );
    card.append(body);
    return card;
  }

  const frame = make("div", "card-photo", "photo goes here");
  if (data.photo) {
    const image = new Image();
    image.alt = data.alt;
    image.draggable = false;
    // The placeholder stays until the picture has really loaded.
    image.onload = () => frame.replaceChildren(image);
    image.src = data.photo;
  }
  const move = make("div", "card-move");
  move.append(make("span", "", data.move), make("span", "", data.power));
  card.append(frame, move, make("p", "", data.text));
  return card;
}

function buildDeck() {
  waiting = cards.map(buildCard);
  // Added back to front so the first card ends up on top.
  deck.replaceChildren(...[...waiting].reverse());
  waiting.forEach(addSwipe);
  arrangeDeck();
}

function arrangeDeck() {
  waiting.forEach((card, depth) => {
    card.style.setProperty("--depth", Math.min(depth, 3));
    card.setAttribute("aria-hidden", depth > 0);
  });
}

async function sendCardUp(card) {
  if (card !== waiting[0]) return;
  waiting.shift();
  arrangeDeck();

  const isLast = waiting.length === 0;
  const start = getComputedStyle(card).transform;
  card.style.pointerEvents = "none";
  document.body.classList.add("busy");

  await play(card, reducedMotion
    ? { opacity: [1, 0] }
    : { transform: [start, `translateY(${-innerHeight - 100}px) rotate(-10deg)`] },
    450, "ease-in");

  card.remove();
  document.body.classList.remove("busy");
  if (isLast) showMessage();
}

function addSwipe(card) {
  let startY = null;
  let startTime = 0;

  card.addEventListener("pointerdown", (event) => {
    if (card !== waiting[0] || !event.isPrimary || event.button !== 0) return;
    startY = event.clientY;
    startTime = event.timeStamp;
    card.setPointerCapture(event.pointerId);
    card.classList.add("dragging");
  });

  card.addEventListener("pointermove", (event) => {
    if (startY === null || !event.isPrimary) return;
    const moved = event.clientY - startY;
    // Follows the finger upwards, but resists being pulled down.
    const y = moved < 0 ? moved : moved * 0.15;
    card.style.transform = `translateY(${y}px) rotate(${y * 0.02}deg)`;
  });

  const release = (event) => {
    if (startY === null || !event.isPrimary) return;
    const moved = event.clientY - startY;
    const speed = moved / Math.max(event.timeStamp - startTime, 1);
    startY = null;

    const tapped = Math.abs(moved) < 6;
    const swiped = moved < -90 || (moved < -25 && speed < -0.4);
    if (event.type === "pointerup" && (tapped || swiped)) sendCardUp(card);

    // Otherwise the CSS transition eases it back into place.
    card.classList.remove("dragging");
    card.style.transform = "";
  };
  card.addEventListener("pointerup", release);
  card.addEventListener("pointercancel", release);
}

deck.addEventListener("keydown", (event) => {
  if (!["ArrowUp", "Enter", " "].includes(event.key)) return;
  event.preventDefault();
  if (!event.repeat && waiting.length) sendCardUp(waiting[0]);
});

/* ========== 3 + 4. MESSAGE AND RESTART ========== */

// The fades are in style.css and replay each time the message is shown.
function showMessage() {
  document.body.classList.add("finale");
  show(message);
  scrollTo(0, 0); // a long letter starts at its first line
  message.focus({ preventScroll: true });
}

find(".restart").addEventListener("click", () => {
  document.body.classList.remove("finale");
  show(packArea);
  scrollTo(0, 0);
  pack.focus({ preventScroll: true });
});

/* ========== 5. SNOW ========== */

const canvas = find(".snow");
const pen = canvas.getContext("2d");
let flakes = [];

function newFlake() {
  const size = 1 + Math.random() * 3;
  return {
    x: Math.random() * innerWidth,
    y: Math.random() * innerHeight,
    size,
    speed: 15 + size * 14, // pixels per second; bigger looks closer
    sway: Math.random() * Math.PI * 2,
  };
}

function resizeSnow() {
  const sharpness = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * sharpness;
  canvas.height = innerHeight * sharpness;
  pen.setTransform(sharpness, 0, 0, sharpness, 0, 0);

  // Keep existing flakes so the snow does not jump when a phone's
  // address bar slides away.
  const count = Math.min(160, Math.round((innerWidth * innerHeight) / 7000));
  flakes.length = Math.min(flakes.length, count);
  while (flakes.length < count) flakes.push(newFlake());
}

let lastTime = performance.now();

function drawSnow(now) {
  const seconds = Math.min(Math.max(now - lastTime, 0) / 1000, 0.1);
  lastTime = now;

  pen.clearRect(0, 0, innerWidth, innerHeight);
  pen.fillStyle = "rgba(255, 255, 255, 0.85)";
  for (const flake of flakes) {
    flake.y += flake.speed * seconds;
    flake.sway += seconds;
    flake.x += Math.sin(flake.sway) * 12 * seconds;
    if (flake.y > innerHeight + 5) {
      flake.y = -5;
      flake.x = Math.random() * innerWidth;
    }
    pen.beginPath();
    pen.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2);
    pen.fill();
  }
  requestAnimationFrame(drawSnow);
}

addEventListener("resize", resizeSnow);
resizeSnow();
requestAnimationFrame(drawSnow);
