import { type ComponentRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import type { SwipeRowProps } from './swipe-row';

/** Ab hier (px) wird entschieden, ob der Finger scrollt oder wischt */
const DECIDE = 10;
/** So weit seitlich, bis die Zeile mitkommt */
const SWIPE_AT = 24;
/** Wischen nur, wenn die Bewegung mindestens doppelt so weit seitlich wie senkrecht geht */
const SIDEWAYS = 2;
/** So weit nach rechts ziehen = erledigt, so weit nach links = Knöpfe bleiben offen */
const DONE_AT = 120;
const OPEN_AT = 60;
const SLIDE_MS = 180;

function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let e = el.parentElement; e; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  }
  return null;
}

/** Ausrollen nach dem Loslassen, bis die Liste steht oder wieder berührt wird */
function glide(el: HTMLElement, speed: number) {
  let last = performance.now();
  let stopped = false;
  window.addEventListener('touchstart', () => (stopped = true), { once: true, capture: true, passive: true });
  const step = (now: number) => {
    const dt = Math.min(now - last, 50);
    last = now;
    el.scrollTop += speed * dt;
    speed *= Math.pow(0.997, dt);
    if (!stopped && Math.abs(speed) > 0.03) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * Wischbare Zeile im Browser. Eigene Umsetzung, weil Swipeable aus react-native-gesture-handler (3.3) hier
 * `touch-action: none` setzt: Auf den Zeilen liess sich damit gar nicht scrollen, und schräges Ziehen hakte Ämtli ab.
 * Hier scrollt der Browser wie gewohnt; nur eine klar waagrechte Bewegung wischt. Beginnt der Finger eher seitlich
 * und geht dann hoch oder runter (Daumenbogen), scrollt Chrome nicht mehr selbst: dann scrollen wir die Liste.
 */
export function SwipeRow(props: SwipeRowProps) {
  const { ref, enabled = true, left, right, children } = props;
  const latest = useRef(props);
  const contentRef = useRef<ComponentRef<typeof View>>(null);
  const leftRef = useRef<ComponentRef<typeof View>>(null);
  const rightRef = useRef<ComponentRef<typeof View>>(null);
  const close = useRef(() => {});

  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const content = contentRef.current as unknown as HTMLElement;
    const leftEl = leftRef.current as unknown as HTMLElement;
    const rightEl = rightRef.current as unknown as HTMLElement;
    let rest = 0; // Ruhelage: 0 = zu, negativ = Knöpfe offen, positiv = erledigt
    let x = 0;
    let start: { x: number; y: number } | null = null;
    let from = 0;
    // held = eher seitlich begonnen, noch offen; drag = wir scrollen; scroll = der Browser scrollt
    let mode: 'undecided' | 'held' | 'swipe' | 'drag' | 'scroll' = 'undecided';
    let scroller: HTMLElement | null = null;
    let lastY = 0;
    let lastT = 0;
    let speed = 0;
    let swallowClick = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function place(to: number, animate: boolean) {
      clearTimeout(timer);
      x = to;
      content.style.transition = animate ? `transform ${SLIDE_MS}ms ease-out` : 'none';
      content.style.transform = to === 0 ? '' : `translateX(${to}px)`;
      // Beim Zurückgleiten bleibt die Fläche bis zum Schluss sichtbar
      if (to !== 0) {
        leftEl.style.visibility = to > 0 ? 'visible' : 'hidden';
        rightEl.style.visibility = to < 0 ? 'visible' : 'hidden';
      }
    }
    function settle(to: number) {
      place(to, true);
      rest = to;
      if (to !== 0) return;
      timer = setTimeout(() => {
        leftEl.style.visibility = 'hidden';
        rightEl.style.visibility = 'hidden';
        latest.current.onClosed();
      }, SLIDE_MS);
    }
    function begin(px: number, py: number) {
      start = { x: px, y: py };
      mode = 'undecided';
      swallowClick = false;
    }
    /** true = wir übernehmen die Bewegung, der Browser soll nicht scrollen */
    function move(px: number, py: number, t: number, touch: boolean): boolean {
      if (!start || mode === 'scroll' || latest.current.enabled === false) return false;
      const dx = px - start.x;
      const dy = py - start.y;
      const [adx, ady] = [Math.abs(dx), Math.abs(dy)];
      if (mode === 'undecided') {
        if (Math.max(adx, ady) < DECIDE) return false;
        mode = adx > ady ? 'held' : 'scroll';
        if (mode === 'scroll') return false;
      }
      if (mode === 'held') {
        if (adx >= SWIPE_AT && adx >= SIDEWAYS * ady) {
          mode = 'swipe';
          from = x - dx;
          latest.current.onDragStart();
        } else if (ady >= DECIDE && adx < SIDEWAYS * ady) {
          mode = touch ? 'drag' : 'scroll';
          scroller = scrollerOf(content);
          lastY = start.y;
          lastT = t;
          speed = 0;
        } else {
          return true;
        }
      }
      if (mode === 'drag') {
        const dt = t - lastT;
        if (dt > 0) speed = 0.6 * ((lastY - py) / dt) + 0.4 * speed;
        if (scroller) scroller.scrollTop += lastY - py;
        lastY = py;
        lastT = t;
        return true;
      }
      if (mode === 'swipe') place(Math.min(content.offsetWidth, Math.max(-rightEl.offsetWidth, from + dx)), false);
      return true;
    }
    function end(cancelled: boolean, t: number) {
      const was = mode;
      start = null;
      mode = 'undecided';
      swallowClick = was === 'swipe' || was === 'drag';
      // Finger zuletzt still gehalten = nicht ausrollen
      if (was === 'drag' && scroller && !cancelled && t - lastT < 60) glide(scroller, speed);
      if (was !== 'swipe') return;
      if (cancelled) return settle(rest);
      if (x >= DONE_AT) {
        settle(content.offsetWidth);
        latest.current.onSwipeRight();
      } else {
        settle(x <= -OPEN_AT ? -rightEl.offsetWidth : 0);
      }
    }

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY);
      else end(true, e.timeStamp);
    };
    const onTouchMove = (e: TouchEvent) => {
      // nicht abbrechbar = der Browser scrollt schon
      if (mode === 'undecided' && !e.cancelable) mode = 'scroll';
      if (move(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp, true) && e.cancelable) e.preventDefault();
    };
    const onTouchEnd = (e: TouchEvent) => end(false, e.timeStamp);
    const onTouchCancel = (e: TouchEvent) => end(true, e.timeStamp);

    // Maus am Computer
    const onMouseMove = (e: PointerEvent) => void move(e.clientX, e.clientY, e.timeStamp, false);
    const onMouseUp = (e: PointerEvent) => {
      window.removeEventListener('pointermove', onMouseMove);
      window.removeEventListener('pointerup', onMouseUp);
      window.removeEventListener('pointercancel', onMouseUp);
      end(e.type === 'pointercancel', e.timeStamp);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      begin(e.clientX, e.clientY);
      window.addEventListener('pointermove', onMouseMove);
      window.addEventListener('pointerup', onMouseUp);
      window.addEventListener('pointercancel', onMouseUp);
    };

    // Nach dem Wischen nichts auslösen; Antippen einer offenen Zeile schliesst sie nur
    const onClick = (e: MouseEvent) => {
      if (!swallowClick && rest === 0) return;
      e.stopPropagation();
      e.preventDefault();
      if (!swallowClick && rest < 0) settle(0);
      swallowClick = false;
    };

    close.current = () => {
      if (rest !== 0) settle(0);
    };
    leftEl.style.visibility = 'hidden';
    rightEl.style.visibility = 'hidden';
    content.addEventListener('touchstart', onTouchStart, { passive: true });
    content.addEventListener('touchmove', onTouchMove, { passive: false });
    content.addEventListener('touchend', onTouchEnd);
    content.addEventListener('touchcancel', onTouchCancel);
    content.addEventListener('pointerdown', onPointerDown);
    content.addEventListener('click', onClick, true);
    return () => {
      clearTimeout(timer);
      content.removeEventListener('touchstart', onTouchStart);
      content.removeEventListener('touchmove', onTouchMove);
      content.removeEventListener('touchend', onTouchEnd);
      content.removeEventListener('touchcancel', onTouchCancel);
      content.removeEventListener('pointerdown', onPointerDown);
      content.removeEventListener('click', onClick, true);
      window.removeEventListener('pointermove', onMouseMove);
      window.removeEventListener('pointerup', onMouseUp);
      window.removeEventListener('pointercancel', onMouseUp);
    };
  }, []);

  // Mehrfachauswahl beginnt: offene Knöpfe wieder zuklappen
  useEffect(() => {
    if (!enabled) close.current();
  }, [enabled]);

  useImperativeHandle(ref, () => ({ close: () => close.current() }), []);

  return (
    <View style={styles.container}>
      <View ref={leftRef} style={styles.left}>
        {left}
      </View>
      <View ref={rightRef} style={styles.right}>
        {right}
      </View>
      <View ref={contentRef} style={styles.content}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { overflow: 'hidden' },
  left: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, flexDirection: 'row' },
  right: { position: 'absolute', top: 0, bottom: 0, right: 0, flexDirection: 'row' },
  content: { userSelect: 'none' },
});
