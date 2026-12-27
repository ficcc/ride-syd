// The first screen: a silent film of the city, the full film with sound, and
// letters that flip like a station's old departure board.

const $ = (id) => document.getElementById(id);

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const saving = navigator.connection?.saveData === true;
export const dark = window.darkTheme ?? matchMedia('(prefers-color-scheme: dark)'); // From theme.js.
export const phone = matchMedia('(max-width: 47.5em)');

/** One Pause for everything that moves by itself: the film here, and the traffic in the city. */
export const paused = {
  on: calm || saving,
  listeners: [],
  set(on) {
    this.on = on;
    this.listeners.forEach((listener) => listener(on));
  },
  /** Calls back now, and each time it changes. */
  listen(listener) {
    this.listeners.push(listener);
    listener(this.on);
  },
};

// The film

const loop = $('loop');
const full = $('film');
let inView = true;

function play() {
  const film = `assets/glide-${dark.matches ? 'night' : 'day'}${phone.matches ? '-phone' : ''}.mp4`;
  if (loop.src && loop.getAttribute('src') !== film) {
    // The theme changed: the right still shows until there is a film to play.
    loop.removeAttribute('src');
    loop.load();
  }
  if (paused.on || !inView || document.hidden || full.open) {
    loop.pause();
    return;
  }
  if (!loop.src) loop.src = film;
  loop.play().catch((why) => {
    // Some phones never start a film by themselves, to save the battery.
    if (why.name === 'NotAllowedError') paused.set(true);
  });
}

paused.listen((on) => {
  $('pause').textContent = on ? 'Play' : 'Pause';
  play();
});
$('pause').addEventListener('click', () => paused.set(!paused.on));
document.addEventListener('visibilitychange', play);
dark.addEventListener('change', play);
new IntersectionObserver(([hero]) => {
  inView = hero.isIntersecting;
  play();
}).observe(loop);

// The player before the credits. Its still is only fetched when someone comes near it.
const watch = document.querySelector('#watch video');
new IntersectionObserver((seen, watcher) => {
  if (!seen.some((one) => one.isIntersecting)) return;
  watcher.disconnect();
  watch.poster = watch.dataset.poster;
}, { rootMargin: '800px' }).observe(watch);
// Some browsers ignore a click on the picture until the video has begun to load.
// The strip along the bottom is the player's own buttons, which some browsers also report.
watch.addEventListener('click', (event) => {
  const picture = event.clientY < watch.getBoundingClientRect().bottom - 90;
  if (!picture || watch.networkState === HTMLMediaElement.NETWORK_LOADING) return;
  setTimeout(() => { if (watch.paused && watch.readyState === 0) watch.play().catch(() => {}); });
});

$('sound').addEventListener('click', (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  full.showModal();
  watch.pause();
  play();
  full.querySelector('video').play().catch(() => {}); // The player's own button is there.
});
$('shut').addEventListener('click', () => full.close());
full.addEventListener('close', () => {
  full.querySelector('video').pause();
  play();
});

// The letters

const LETTERS = 'abcdefghijklnoprstuvwyBCJKQST0123456789';
const FLIP = 58;
const latest = new WeakMap();

/** Flips a sign to some words, one cell a letter. `length` keeps cells free for longer ones. */
export function flap(sign, text, length = text.length) {
  while (sign.children.length < length) {
    const cell = document.createElement('i');
    cell.append(document.createElement('b'));
    sign.append(cell);
  }
  const turn = {};
  latest.set(sign, turn);
  [...sign.children].forEach((cell, place) => {
    const letter = cell.firstChild;
    const wanted = text[place] ?? ' ';
    let flips = calm || letter.textContent === wanted ? 0 : Math.min(12, Math.floor(3 + place * 0.7 + Math.random() * 5));
    const flip = () => {
      if (latest.get(sign) !== turn) return;
      cell.classList.remove('turning');
      if (flips === 0) {
        letter.textContent = wanted;
        cell.classList.toggle('gap', wanted === ' ');
        return;
      }
      flips -= 1;
      letter.textContent = LETTERS[Math.floor(Math.random() * LETTERS.length)];
      void cell.offsetWidth; // Starts the movement again.
      cell.classList.add('turning');
      setTimeout(flip, FLIP);
    };
    flip();
  });
}

// The heading keeps its words for screen readers, and flips a copy.
const heading = document.querySelector('h1');
const words = document.createElement('span');
words.className = 'said';
words.textContent = heading.textContent;
for (const line of heading.querySelectorAll('.flap')) {
  const text = line.textContent;
  line.ariaHidden = 'true';
  line.replaceChildren();
  flap(line, text);
}
heading.prepend(words);
