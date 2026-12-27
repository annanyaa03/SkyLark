import { createDeepSky } from './vendor/deep-sky-background/index.js';

const target = document.getElementById('sky-bg') || document.body;

try {
  const sky = createDeepSky(target, {
    speed: 0.75,
    click: 'none',
    nebula: false,
    daylight: false,
    aurora: false,
    rays: false,
    glow: false,
    stars: {
      density: 2,
      size: 1.1,
      twinkle: 0.7,
      parallax: 1.4,
      speed: 1.4,
    },
    grid: false,
    cursor: false,
    quality: 'ultra',
    palette: { dark: { stars: ['#aadcff', '#584195', '#7b7660'] } },
  });

  sky.pulse();
  window.skylarkSky = sky;
} catch (err) {
  console.warn('Deep Sky disabled:', err);
}
