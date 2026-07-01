import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const DEFAULTS = {
  opacity: 0,
  y: 50,
  duration: 0.8,
};

export function fadeIn(target, overrides = {}) {
  return gsap.from(target, { ...DEFAULTS, ...overrides });
}

export function fadeInOnScroll(target, triggerEl, overrides = {}) {
  return gsap.from(target, {
    scrollTrigger: {
      trigger: triggerEl || target,
      start: 'top 80%',
    },
    ...DEFAULTS,
    ...overrides,
  });
}

export function animateSections(selector) {
  gsap.utils.toArray(selector).forEach((section) => {
    fadeInOnScroll(section, section);
  });
}
