// Smooth scrolling for the whole site (Lenis). Wheel and trackpad scrolling glide instead of
// stepping; touch scrolling stays native so phones feel normal. Links to #sections glide too.
// Off for people who ask their device for reduced motion.
import Lenis from '../vendor/lenis/lenis.mjs';
import '../vendor/lenis/lenis.css';

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const lenis = new Lenis({ duration: 1.1, easing: (t: number) => 1 - Math.pow(1 - t, 4), anchors: { offset: 0 } });
  const raf = (time: number) => { lenis.raf(time); requestAnimationFrame(raf); };
  requestAnimationFrame(raf);
  (window as any).__lenis = lenis;
}
